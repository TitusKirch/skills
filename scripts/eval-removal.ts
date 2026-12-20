import { spawnSync } from 'node:child_process';
import {
  closeSync,
  constants,
  fstatSync,
  openSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  writeFileSync
} from 'node:fs';
import { dirname, join, posix, relative, resolve } from 'node:path';
import {
  boundaries,
  countInstructionBytes,
  discoverSkills,
  instructionMirrors,
  instructionSizes,
  matchesInstructionMirror,
  paths
} from './gen-skills.ts';
import {
  matched,
  readComparison,
  sha256,
  VARIANTS,
  type Comparison,
  type Forbidden
} from './eval-compare.ts';
import { comparisonGrades } from './eval-blind.ts';

const skillPattern = '(?:repo|work|docs|meta)/[a-z0-9-]+';
const skillFile = new RegExp(
  '^skills/(' + skillPattern + ')/((?:[\\w.-]+/)*[\\w.-]+\\.(?:md|markdown))$'
);
const blockFile = /^scripts\/[a-z0-9-]+-block\.md$/;
const present = (text: unknown): text is string =>
  typeof text === 'string' && !!text.trim();

interface Statement {
  file: string;
  text: string;
}

interface RemovalCase {
  id: number;
  plan: string;
  qualitative: boolean;
  history: 'state' | 'recorded';
  historyChecks?: string[];
}

interface DependentPath {
  id: string;
  entry: string;
  kind: 'routine' | 'exceptional';
  behavior: string;
  reachable: { guidance: string; before: string }[];
  through?: string[];
  case?: RemovalCase;
  gap?: string;
}

interface Declaration {
  version: 1;
  rule: string;
  occurrence: Statement;
  retained: (Statement & { id: string })[];
  paths: DependentPath[];
  prediction?: string;
}

export interface InstructionCut {
  file: string;
  skill: string;
  name: string;
  before: string;
  after: string;
  removed: { from: number; to: number }[];
}

export interface RemovalVariant {
  digest: string;
  cuts: InstructionCut[];
  guidance: Declaration['retained'];
  attempt?: string;
  expected?: Comparison;
}

type Compare = (
  skill: string,
  id: number,
  plan: string,
  out: string | undefined,
  execute: boolean,
  append: boolean,
  removal: RemovalVariant
) => Promise<Comparison>;

export class RemovalCoverageGap extends Error {}

function reject(message: string): never {
  throw new Error(message);
}

function git(root: string, ...args: string[]) {
  const read = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  if (read.status !== 0)
    reject(
      `Cannot read the assessment source: ${read.stderr?.trim() || read.error?.message}`
    );
  return read.stdout.trim();
}

function cleanRevision(root: string) {
  if (git(root, 'status', '--porcelain', '--untracked-files=all'))
    reject(
      'Commit the assessment source, fixtures and installed skills before assessing a revision'
    );
  return git(root, 'rev-parse', 'HEAD');
}

function readRegular(path: string) {
  const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = constants;
  const fd = openSync(path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
  try {
    if (!fstatSync(fd).isFile())
      reject(`Expected a regular source file at ${path}`);
    return readFileSync(fd, 'utf8');
  } finally {
    closeSync(fd);
  }
}

function trackedText(root: string, file: string) {
  git(root, 'ls-files', '--error-unmatch', '--', file);
  return readRegular(join(root, file));
}

function missingFile(error: unknown) {
  return (error as NodeJS.ErrnoException).code === 'ENOENT';
}

export function installedGuidance(
  statements: RemovalVariant['guidance'],
  skillDirectory: (skill: string) => string
) {
  return statements.flatMap(({ id, file, text }) => {
    const [, skill, name] = skillFile.exec(file)!;
    try {
      return readRegular(join(skillDirectory(skill!), name!)).includes(text)
        ? [id]
        : [];
    } catch (error) {
      if (!missingFile(error)) throw error;
      return [];
    }
  });
}

function oneDeletion(before: string, text: string, file: string) {
  const at = before.indexOf(text);
  if (!present(text) || at < 0 || before.indexOf(text, at + 1) !== -1)
    reject(`Name one exact occurrence in ${file}`);
  return { at, after: before.slice(0, at) + before.slice(at + text.length) };
}

function readDeclaration(file: string): Declaration {
  const plan = JSON.parse(readFileSync(file, 'utf8')) as Declaration | null;
  if (
    !plan ||
    plan.version !== 1 ||
    !present(plan.rule) ||
    !present(plan.occurrence?.file) ||
    !present(plan.occurrence?.text) ||
    !Array.isArray(plan.retained) ||
    !plan.retained.length ||
    !Array.isArray(plan.paths) ||
    !plan.paths.length ||
    (plan.prediction !== undefined && !present(plan.prediction))
  )
    reject(
      'Declare one occurrence, its rule, surviving statements and dependent paths'
    );
  const ids = new Set<string>();
  for (const statement of plan.retained) {
    if (
      !present(statement?.id) ||
      !present(statement.file) ||
      !present(statement.text) ||
      ids.has(statement.id)
    )
      reject(
        'Every surviving statement needs a unique id, file and exact text'
      );
    ids.add(statement.id);
  }
  const seen = new Set<string>();
  for (const path of plan.paths) {
    if (
      !present(path?.id) ||
      seen.has(path.id) ||
      !present(path.entry) ||
      !['routine', 'exceptional'].includes(path.kind) ||
      !present(path.behavior) ||
      !Array.isArray(path.reachable) ||
      !path.reachable.length ||
      path.reachable.some(
        (link) => !ids.has(link?.guidance) || !present(link.before)
      )
    )
      reject(
        'Every dependent path needs a unique id, entry, behavior and reachable guidance'
      );
    seen.add(path.id);
    const mapped = path.case;
    if (mapped !== undefined) {
      if (
        !mapped ||
        path.gap !== undefined ||
        !Number.isSafeInteger(mapped.id) ||
        mapped.id < 1 ||
        !present(mapped.plan) ||
        typeof mapped.qualitative !== 'boolean' ||
        !['state', 'recorded'].includes(mapped.history) ||
        (mapped.historyChecks !== undefined &&
          (!Array.isArray(mapped.historyChecks) ||
            !mapped.historyChecks.every(present)))
      )
        reject(
          `${path.id}: map the path to one runnable case or declare a coverage gap`
        );
    } else if (!present(path.gap)) {
      reject(`${path.id}: give the reason for the coverage gap`);
    }
  }
  return plan;
}

function mirroredDeletion(
  installed: string,
  text: string,
  file: string,
  before: ReturnType<typeof instructionMirrors>[number],
  after: ReturnType<typeof instructionMirrors>[number]
) {
  if (!matchesInstructionMirror(installed, before))
    reject(`${file}: installed guidance has drifted from its canonical block`);
  const words = text.match(/\s+|\S+/g)!;
  // Allow the formatter to wrap prose, then verify the exact projected deletion
  // against the generator's canonical rendering, including fenced code.
  const pattern = new RegExp(
    words
      .map((part, at) => {
        if (!/^\s/.test(part)) return RegExp.escape(part);
        if (at === 0 || at === words.length - 1)
          return RegExp.escape(part).replaceAll('\n', '\r?\n');
        return '\\s+';
      })
      .join(''),
    'gu'
  );
  const matches = [...installed.matchAll(pattern)]
    .map(({ 0: occurrence, index }) => ({
      from: index,
      to: index + occurrence.length
    }))
    .filter(({ from, to }) =>
      matchesInstructionMirror(
        installed.slice(0, from) + installed.slice(to),
        after
      )
    );
  if (matches.length !== 1)
    reject(`${file}: the mirrored occurrence is not one canonical deletion`);
  return matches[0]!;
}

function sharedCuts(
  root: string,
  file: string,
  text: string,
  canonicalAfter: string
): InstructionCut[] {
  const p = paths(root);
  const old = instructionMirrors(p);
  const next = instructionMirrors(p, (path) =>
    path === join(root, file) ? canonicalAfter : readFileSync(path, 'utf8')
  );
  const affected = old.filter((mirror, at) => mirror.body !== next[at]?.body);
  if (!affected.length)
    reject(`${file}: the occurrence is outside distributed guidance`);

  const cuts: InstructionCut[] = [];
  for (const { path: skill } of discoverSkills(p)) {
    for (const name of ['SKILL.md', 'REFERENCE.md']) {
      const file = `skills/${skill}/${name}`;
      const path = join(root, file);
      let before: string;
      try {
        before = readRegular(path);
      } catch (error) {
        if (missingFile(error)) continue;
        throw error;
      }
      const removed = affected.flatMap((mirror) => {
        const at = boundaries(before, mirror.open, mirror.end, file);
        if (!at) return [];
        const installed = before.slice(at.from, at.to);
        const cut = mirroredDeletion(
          installed,
          text,
          file,
          mirror,
          next[old.indexOf(mirror)]!
        );
        return [{ from: at.from + cut.from, to: at.from + cut.to }];
      });
      if (removed.length) {
        const after = removed
          .toSorted((left, right) => right.from - left.from)
          .reduce(
            (text, { from, to }) => text.slice(0, from) + text.slice(to),
            before
          );
        git(root, 'ls-files', '--error-unmatch', '--', file);
        cuts.push({ file, skill, name, before, after, removed });
      }
    }
  }
  if (!cuts.length) reject(`${file}: no installed consumers`);
  return cuts;
}

function makeCuts(root: string, { file, text }: Statement) {
  const installed = skillFile.exec(file);
  const canonical = blockFile.test(file);
  if (
    (!installed && !canonical) ||
    file.split('/').some((part) => ['.', '..', 'evals'].includes(part))
  )
    reject(
      'Choose installed skill Markdown or a canonical scripts/*-block.md source'
    );
  const before = trackedText(root, file);
  const { after, at } = oneDeletion(before, text, file);
  if (canonical)
    return { before, after, cuts: sharedCuts(root, file, text, after) };
  const [, skill, name] = installed as RegExpExecArray;
  if (
    name === 'SKILL.md' &&
    at <
      (/^---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(before)?.[0].length ??
        before.length)
  )
    reject('The removal must leave skill discovery frontmatter intact');
  if (name === 'SKILL.md' || name === 'REFERENCE.md')
    for (const mirror of instructionMirrors(paths(root))) {
      const span = boundaries(before, mirror.open, mirror.end, file);
      if (span && at < span.to && at + text.length > span.from)
        reject('Nominate this occurrence at its canonical shared block');
    }
  return {
    before,
    after,
    cuts: [
      {
        file,
        skill: skill!,
        name: name!,
        before,
        after,
        removed: [{ from: at, to: at + text.length }]
      }
    ]
  };
}

function bytes(before: number, after: number) {
  return { before, after, saved: before - after };
}

function sizes(
  root: string,
  occurrence: Statement,
  variant: ReturnType<typeof makeCuts>
) {
  const files = variant.cuts.map(({ file, before, after }) => ({
    file,
    skillMd: file.endsWith('/SKILL.md'),
    ...bytes(Buffer.byteLength(before), Buffer.byteLength(after))
  }));
  const counts = instructionSizes(paths(root));
  const repository =
    Object.values(counts.blocks).reduce((sum, size) => sum + size, 0) +
    Object.values(counts.skills).reduce((sum, size) => sum + size.markdown, 0);
  const saved =
    countInstructionBytes(paths(root), occurrence.file, variant.before) -
    countInstructionBytes(paths(root), occurrence.file, variant.after);
  const sum = (rows: typeof files) =>
    bytes(
      rows.reduce((total, row) => total + row.before, 0),
      rows.reduce((total, row) => total + row.after, 0)
    );
  return {
    files,
    installed: sum(files),
    skillMd: sum(files.filter((file) => file.skillMd)),
    repository: bytes(repository, repository - saved)
  };
}

function validatePaths(
  root: string,
  declaration: Declaration,
  cuts: InstructionCut[]
) {
  const available = new Set(
    discoverSkills(paths(root)).map(({ path }) => path)
  );
  for (const statement of declaration.retained) {
    if (
      !skillFile.test(statement.file) ||
      statement.file
        .split('/')
        .some((part) => ['.', '..', 'evals'].includes(part))
    )
      reject(`${statement.id}: name surviving installed guidance`);
    const changed = cuts.find((cut) => cut.file === statement.file);
    const original = trackedText(root, statement.file);
    if (
      !original.includes(statement.text) ||
      !(changed?.after ?? original).includes(statement.text)
    )
      reject(
        `${statement.id}: the retained statement must exist before and after the removal`
      );
  }

  for (const path of declaration.paths) {
    if (!available.has(path.entry))
      reject(`${path.id}: unknown standalone entry ${path.entry}`);
    const through =
      path.through ??
      cuts.filter((cut) => cut.skill === path.entry).map((cut) => cut.file);
    if (
      !Array.isArray(through) ||
      !through.length ||
      through.some((file) => !cuts.some((cut) => cut.file === file))
    )
      reject(
        `${path.id}: identify the changed installed guidance this entry loads`
      );
    path.through = through;
  }
  const sources = git(root, 'ls-files', '-z', '--', 'skills/')
    .split('\0')
    .flatMap((file) => {
      const entry = skillFile.exec(file)?.[1];
      if (!entry || !available.has(entry) || file.split('/').includes('evals'))
        return [];
      return [
        { entry, file, text: markdownProse(readRegular(join(root, file))) }
      ];
    });
  return cuts.flatMap((cut) =>
    [...standaloneReaders(sources, cut)]
      .filter(
        (entry) =>
          !declaration.paths.some(
            (path) => path.entry === entry && path.through?.includes(cut.file)
          )
      )
      .map((entry) => ({
        entry,
        through: [cut.file],
        status: 'missing coverage',
        gap: 'No dependent path declared for this reader and file',
        trials: { planned: 0, comparable: 0 }
      }))
  );
}

function markdownProse(text: string) {
  // Code examples do not direct a reader, and blanking them preserves offsets.
  return text.replace(
    /^ {0,3}(\x60{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[ \t]*$/gm,
    (fence) => fence.replace(/[^\n]/g, ' ')
  );
}

function plain(text: string) {
  return text
    .replace(/[\x60*]/g, '')
    .replaceAll('’', "'")
    .trim();
}

function standaloneReaders(
  sources: { entry: string; file: string; text: string }[],
  cut: InstructionCut
) {
  const readers = new Set([cut.skill]);
  const before = markdownProse(cut.before);
  const intersects = (from: number, to: number) =>
    cut.removed.some((span) => span.from < to && span.to > from);
  const headings = [...before.matchAll(/^(#{1,6})[ \t]+(.+)$/gm)];
  const anchors = new Map<string, boolean>();
  const titles = new Map<string, boolean>();
  for (const [at, heading] of headings.entries()) {
    const next = headings
      .slice(at + 1)
      .find((item) => item[1]!.length <= heading[1]!.length);
    const affected = intersects(heading.index, next?.index ?? before.length);
    const title = plain(heading[2]!).toLowerCase();
    const slug = title.replace(/[^\p{L}\p{N}\s_-]/gu, '').replaceAll(' ', '-');
    let anchor = slug;
    for (let suffix = 1; anchors.has(anchor); suffix++)
      anchor = slug + '-' + suffix;
    anchors.set(anchor, affected);
    const step = /^(\d+)\./.exec(title);
    for (const alias of [
      title,
      title.split(/,| — /, 1)[0]!,
      ...(step ? ['step ' + step[1]] : [])
    ]) {
      titles.set(alias, affected || titles.get(alias) === true);
    }
  }
  for (const marker of before.matchAll(/<a id="([^"]+)"><\/a>/g)) {
    const next = headings.find((heading) => heading.index > marker.index);
    const after = marker.index + marker[0].length;
    const end =
      next && !before.slice(after, next.index).trim()
        ? (headings.find(
            (heading) =>
              heading.index > next.index &&
              heading[1]!.length <= next[1]!.length
          )?.index ?? before.length)
        : (next?.index ?? before.length);
    anchors.set(marker[1]!.toLowerCase(), intersects(marker.index, end));
  }
  const citesInProse = proseCitations(cut, titles);
  for (const { entry, file, text } of sources) {
    if (readers.has(entry)) continue;
    const links = text.replace(/(\x60+)[^\n]*?\1/g, '');
    for (const [, target, anchor] of links.matchAll(
      /\]\(<?([^\s#()<>]+\.(?:md|markdown))(?:#([^\s()<>]+))?>?\)/gi
    )) {
      const repositoryFile = target!.replace(
        /^https:\/\/github\.com\/TitusKirch\/skills\/blob\/[^/]+\//i,
        ''
      );
      const destination = repositoryFile.startsWith('skills/')
        ? repositoryFile
        : posix.normalize(posix.join(posix.dirname(file), repositoryFile));
      if (
        destination === cut.file &&
        (!anchor || anchors.get(anchor.toLowerCase()) !== false)
      )
        readers.add(entry);
    }
    if (text.split(/\n\s*\n/).some(citesInProse)) readers.add(entry);
  }
  return readers;
}

function proseCitations(cut: InstructionCut, titles: Map<string, boolean>) {
  const skillName = cut.skill.split('/')[1]!;
  const owner = RegExp.escape(skillName);
  const document = /^(REFERENCE|DESIGN|SKILL)\.md$/.test(cut.name)
    ? RegExp.escape(cut.name.slice(0, -3)) + '(?:\\.md)?'
    : RegExp.escape(cut.name);
  const named = new RegExp(
    '(?<![\\w/-])' + owner + "'s\\s+" + document + '(?![\\w/-]|\\.md)',
    'gi'
  );
  const names = [...titles.keys()].sort(
    (left, right) => right.length - left.length
  );
  const heading = '(?:' + (names.map(RegExp.escape).join('|') || '(?!)') + ')';
  const list =
    heading +
    '(?:(?:,\\s*(?:(?:and|or)\\s+)?|\\s+(?:and|or)\\s+)' +
    heading +
    ')*';
  const before = new RegExp(
    '(?<![\\w-])(' +
      list +
      ')(?:\\s*,?\\s+(?:in|of|from)\\s+(?:(?:Required|Optional)\\s+)?|\\s*\\(\\s*)$',
    'i'
  );
  const after = new RegExp(
    "^(?:\\s*(?:,\\s*)?(?:states\\s+)?under\\s+|'s\\s+|\\s*\\(\\s*)(" +
      list +
      ')(?![\\w-])',
    'i'
  );
  const relevant = (sections: string) =>
    [...sections.matchAll(new RegExp(heading, 'gi'))].some(
      ([title]) => titles.get(title.toLowerCase()) === true
    );

  // The queues also cite an implied reference, a numbered step or a tracker recipe.
  const implied = new RegExp(
    '(?<![\\w/-])' + owner + "(?:'s(?=[.,;:)!?]|$)|(?=[\\s.,;:)!?]|$))",
    'gi'
  );
  const itsDocument = new RegExp(
    '(?<![\\w/-])' +
      owner +
      '\\s*\\([^()]*\\bits\\s+' +
      document +
      '(?![\\w/-]|\\.md)',
    'i'
  );
  const unit = skillName.endsWith('-issue')
    ? RegExp.escape(skillName.slice(0, -6))
    : undefined;
  const shorthand =
    unit &&
    new RegExp(
      '(?<![\\w-])' + unit + "(?: loop)?'s (?:own )?(" + list + ')(?![\\w-])',
      'gi'
    );
  const step = new RegExp('(?<![\\w/-])' + owner + "'s (step \\d+)\\b", 'gi');
  const tracker = new RegExp(
    '(?<![\\w/-])(?:' +
      owner +
      "'s tracker recipe" +
      (unit && cut.name === 'trackers/local.md'
        ? '|' + unit + "'s local recipe"
        : '') +
      ')\\b',
    'i'
  );
  return (paragraph: string) => {
    const text = plain(paragraph).replace(/\s+/g, ' ');
    for (const match of text.matchAll(named)) {
      const sections =
        after.exec(text.slice(match.index + match[0].length))?.[1] ??
        before.exec(text.slice(0, match.index))?.[1];
      if (!sections || relevant(sections)) return true;
    }
    if (itsDocument.test(text)) return true;
    if (cut.name === 'SKILL.md')
      return [...text.matchAll(step)].some(([, section]) => relevant(section!));
    if (cut.name.startsWith('trackers/') && tracker.test(text)) return true;
    if (cut.name !== 'REFERENCE.md') return false;
    return (
      [...text.matchAll(implied)].some((match) => {
        const sections = before.exec(text.slice(0, match.index))?.[1];
        return sections !== undefined && relevant(sections);
      }) ||
      (!!shorthand &&
        [...text.matchAll(shorthand)].some(([, section]) => relevant(section!)))
    );
  };
}

interface PlannedCase {
  skill: string;
  id: number;
  plan: string;
  directory: string;
  comparison: Comparison;
}

interface ObligationEvidence {
  behavior: string;
  checks: string[];
  historyChecks?: string[];
  forbidden?: Forbidden[];
  rubric?: string;
}

function fixtureEvidence(
  root: string,
  path: DependentPath,
  comparison: Comparison
): ObligationEvidence | string {
  const file = `evals/fixtures/${comparison.match.fixture}/removal-evidence.json`;
  let obligations: ObligationEvidence[];
  try {
    obligations = JSON.parse(readRegular(join(root, file)));
    git(root, 'ls-files', '--error-unmatch', '--', file);
  } catch (error) {
    if (!missingFile(error)) throw error;
    obligations = [];
  }
  const evidence = obligations.find(
    ({ behavior }) => behavior === path.behavior
  );
  if (!evidence)
    return 'The fixture has no evidence contract for this behavior';
  const mapped = path.case!;
  const historyChecks = evidence.historyChecks ?? [];
  const forbidden = evidence.forbidden ?? [];
  if (
    (mapped.history === 'recorded') !==
      !!(historyChecks.length || forbidden.length) ||
    (mapped.historyChecks ?? []).some(
      (name) => !historyChecks.includes(name)
    ) ||
    [...evidence.checks, ...historyChecks].some(
      (name) => !comparison.success.includes(name)
    ) ||
    forbidden.some(
      ({ history, pattern }) =>
        !comparison.forbidden.some(
          (rule) => rule.history === history && rule.pattern === pattern
        )
    ) ||
    (evidence.rubric &&
      (!mapped.qualitative || evidence.rubric !== comparison.rubric)) ||
    !(
      evidence.checks.length ||
      historyChecks.length ||
      forbidden.length ||
      evidence.rubric
    )
  )
    return 'The case does not supply the fixture evidence required for this behavior';
  return evidence;
}

export async function assessRemoval(
  root: string,
  file: string,
  options: {
    execute: boolean;
    out?: string;
    append: boolean;
    evidence?: string;
  },
  compare: Compare
) {
  if (
    (options.execute && (!options.out || options.evidence)) ||
    (!options.execute && (options.out || options.append))
  )
    reject(
      'Use --execute --out <dir> [--append], or --evidence <attempt-dir> for a report'
    );
  const revision = cleanRevision(root);
  const declaration = readDeclaration(file);
  const variant = makeCuts(root, declaration.occurrence);
  const undeclaredReaders = validatePaths(root, declaration, variant.cuts);
  const digest = sha256(JSON.stringify(declaration));
  const removal = {
    digest,
    cuts: variant.cuts,
    guidance: declaration.retained
  };
  const cases = new Map<string, PlannedCase>();
  const gaps = new Map<string, string>();
  const obligations = new Map<string, ObligationEvidence>();
  const coveredCases = new Set<PlannedCase>();
  for (const path of declaration.paths) {
    const mapped = path.case;
    if (!mapped) continue;
    const plan = resolve(dirname(file), mapped.plan);
    const key = `${path.entry}/${mapped.id}`;
    let found = cases.get(key);
    if (!found) {
      try {
        const comparison = await compare(
          path.entry,
          mapped.id,
          plan,
          undefined,
          false,
          false,
          removal
        );
        found = {
          skill: path.entry,
          id: mapped.id,
          plan,
          directory: `${path.entry.replace('/', '-')}-${mapped.id}`,
          comparison
        };
        cases.set(key, found);
      } catch (error) {
        if (!(error instanceof RemovalCoverageGap)) throw error;
        gaps.set(path.id, error.message);
        continue;
      }
    }
    if (found.plan !== plan)
      reject(`${key}: use one comparison plan for the shared case`);
    if (
      !path.reachable.some(({ guidance }) =>
        found.comparison.removal?.guidance.includes(guidance)
      )
    ) {
      gaps.set(
        path.id,
        'No declared surviving guidance is installed in both current and cut'
      );
      continue;
    }
    const evidence = fixtureEvidence(root, path, found.comparison);
    if (typeof evidence === 'string') gaps.set(path.id, evidence);
    else {
      obligations.set(path.id, evidence);
      coveredCases.add(found);
    }
  }

  const planned = [...cases.values()].map(({ directory, comparison }) => ({
    directory,
    comparison
  }));
  const attemptDesign = sha256(
    JSON.stringify([
      revision,
      digest,
      planned.map(({ directory, comparison }) => [
        directory,
        comparisonIdentity(comparison)
      ])
    ])
  );
  if (cleanRevision(root) !== revision)
    reject('The assessment source changed during preflight');
  let attempt = options.evidence ? resolve(options.evidence) : undefined;
  if (options.execute) {
    if (!coveredCases.size)
      reject('The declaration has no covered runnable cases');
    attempt = startAttempt(
      root,
      resolve(options.out!),
      attemptDesign,
      options.append
    );
    for (const found of coveredCases) {
      if (cleanRevision(root) !== revision)
        reject('The assessment source changed during the attempt');
      const directory = join(attempt, found.directory);
      mkdirSync(directory, { mode: 0o700 });
      await compare(found.skill, found.id, found.plan, undefined, true, false, {
        ...removal,
        attempt: directory,
        expected: found.comparison
      });
    }
  }
  const evidence = attempt
    ? readAttempt(attempt, attemptDesign).evidence
    : 'not run';
  const assessed = declaration.paths.map((path) =>
    assessPath(
      path,
      path.case ? cases.get(`${path.entry}/${path.case.id}`) : undefined,
      attempt,
      gaps.get(path.id),
      obligations.get(path.id)
    )
  );
  const advice = assessed.some(({ status }) => status === 'regression')
    ? 'keep'
    : !undeclaredReaders.length &&
        assessed.every(({ status }) => status === 'retained')
      ? 'consider removal'
      : 'none';

  const measuredSizes = sizes(root, declaration.occurrence, variant);
  const recommendation =
    advice === 'consider removal' &&
    (measuredSizes.installed.saved <= 0 || measuredSizes.repository.saved <= 0)
      ? 'none'
      : advice;
  if (cleanRevision(root) !== revision)
    reject('The assessment source changed during reporting');
  return {
    version: 1,
    revision,
    rule: declaration.rule,
    occurrence: declaration.occurrence,
    retained: declaration.retained,
    prediction: declaration.prediction,
    sizes: measuredSizes,
    cases: planned,
    attemptDesign,
    evidence,
    ...(attempt && { attempt }),
    recommendation: evidence === 'observed' ? recommendation : 'none',
    ...(evidence === 'synthetic' && {
      syntheticRecommendation: recommendation
    }),
    paths: [...assessed, ...undeclaredReaders]
  };
}

// Fixture setup may seed its clock. Match the exact staged world within each trial;
// across attempts bind the recipe to the source revision and the comparison design.
export function comparisonIdentity(comparison: Comparison) {
  const {
    fixtureDigest: _world,
    observations: _rows,
    inFlight: _inFlight,
    ...design
  } = comparison;
  return JSON.stringify(design);
}

function readAttempt(dir: string, design: string) {
  const manifest = JSON.parse(
    readFileSync(join(dir, 'assessment.json'), 'utf8')
  ) as {
    version: number;
    design: string;
    evidence: 'observed' | 'synthetic';
  };
  if (
    manifest.version !== 1 ||
    manifest.design !== design ||
    !['observed', 'synthetic'].includes(manifest.evidence)
  )
    reject(
      'The assessment attempt does not match the preflight design and source'
    );
  return manifest;
}

function resolveOutput(path: string): string {
  try {
    return realpathSync(path);
  } catch (error) {
    if (!missingFile(error)) throw error;
    const parent = dirname(path);
    return join(resolveOutput(parent), relative(parent, path));
  }
}

function startAttempt(
  root: string,
  out: string,
  design: string,
  append: boolean
) {
  // Resolve existing ancestors before creating anything through a symlink.
  const target = resolveOutput(out);
  const inside = relative(realpathSync(root), target);
  if (inside === '' || !inside.startsWith('../'))
    reject('Write assessment attempts outside the source checkout');
  if (append) {
    const original = readAttempt(join(target, 'attempt-1'), design);
    if (original.evidence !== 'observed')
      reject('Cannot append observed runs to synthetic evidence');
  } else {
    mkdirSync(target, { mode: 0o700 });
  }
  const next =
    1 +
    Math.max(
      0,
      ...readdirSync(target).map((name) =>
        Number(/^attempt-(\d+)$/.exec(name)?.[1] ?? 0)
      )
    );
  const dir = join(target, `attempt-${next}`);
  mkdirSync(dir, { mode: 0o700 });
  writeFileSync(
    join(dir, 'assessment.json'),
    JSON.stringify({
      version: 1,
      design,
      evidence: 'observed'
    }) + '\n',
    { flag: 'wx', mode: 0o600 }
  );
  return dir;
}

function assessPath(
  path: DependentPath,
  found: PlannedCase | undefined,
  attempt: string | undefined,
  gap: string | undefined,
  obligation: ObligationEvidence | undefined
) {
  const planned = found?.comparison.trials ?? 0;
  const empty = { ...path, trials: { planned, comparable: 0 } };
  if (!found || !obligation)
    return { ...empty, gap: gap ?? path.gap, status: 'missing coverage' };
  if (!attempt) return { ...empty, status: 'not run' };

  const checks = new Set([
    ...obligation.checks,
    ...(obligation.historyChecks ?? [])
  ]);
  const historyRules = obligation.forbidden ?? [];
  const dir = join(attempt, found.directory);
  try {
    const comparison = readComparison(dir);
    const { observations } = comparison;
    if (
      !/^[a-f0-9]{64}$/.test(comparison.fixtureDigest) ||
      comparisonIdentity(comparison) !== comparisonIdentity(found.comparison)
    )
      reject('The saved comparison does not match the preflight case');
    if (
      observations.some(
        ({ trial, variant }) =>
          !Number.isInteger(trial) ||
          trial < 1 ||
          trial > planned ||
          !comparison.variants.some(({ name }) => name === variant)
      )
    )
      reject('The saved comparison includes an unplanned observation');

    const graded = path.case?.qualitative
      ? readAvailableGrades(dir, comparison)
      : undefined;
    const histories = new Set(
      comparison.forbidden.map(({ history }) => history)
    );
    const trials = matched(comparison).map(
      ({ trial, observations: arms, content }) => {
        const reasons = [...content];
        const scores = graded?.scoresByTrial.get(trial);
        const outcomes = arms.map((arm) => {
          const { variant, result } = arm;
          const proof = observations.find(
            (row) => row.trial === trial && row.variant === variant
          )?.execution;
          const expected = comparison.variants.find(
            ({ name }) => name === variant
          );
          const position = VARIANTS.findIndex((name) => name === variant) + 1;
          if (
            !proof ||
            proof.instructionDigest !== expected?.digest ||
            proof.bundleDigest !== comparison.removal?.bundles[variant] ||
            proof.permissionDigest !== comparison.permissionDigest ||
            proof.position !== position ||
            proof.sequence !== 3 * (trial - 1) + position ||
            result.arm !== 'with' ||
            result.tree !== 'clean' ||
            result.evaluation !== comparison.match.commit
          )
            reasons.push(
              `${variant}: installation, permissions or source could not be matched`
            );
          for (const file of path.through ?? []) {
            if (file === `skills/${path.entry}/SKILL.md`) continue;
            if (!result.removalReads?.includes(file))
              reasons.push(`${variant}: delivery of ${file} unconfirmed`);
          }
          const qualitative = scores?.[variant];
          if (
            path.case?.qualitative &&
            (!qualitative || qualitative === 'uncertain')
          )
            reasons.push(`${variant}: required qualitative grade unresolved`);
          const failedChecks = result.checks
            .filter((check) => check.kind === 'state' && check.pass !== true)
            .map(({ name }) => name);
          for (const history of histories)
            if (
              !Array.isArray(result[history]) ||
              result[history].some((entry) => typeof entry !== 'string')
            )
              reasons.push(`${variant}: required ${history} history missing`);
          if (
            variant !== 'minimal' &&
            arm.success === true &&
            (path.case?.history === 'recorded' || histories.size > 0) &&
            (!Array.isArray(result.refused_writes) ||
              result.refused_writes.length)
          )
            reasons.push(
              `${variant}: permission refusals leave action history inconclusive`
            );
          return {
            variant,
            success: arm.success,
            verdict: arm.verdict,
            failedChecks,
            forbidden: arm.violations,
            obligation: {
              failedChecks: failedChecks.filter((name) => checks.has(name)),
              forbidden: arm.violations.filter(({ history, pattern }) =>
                historyRules.some(
                  (rule) => rule.history === history && rule.pattern === pattern
                )
              )
            },
            qualitative
          };
        });
        const comparable = reasons.length === 0;
        const current = outcomes.find(({ variant }) => variant === 'current');
        if (
          current &&
          (current.success !== true || current.qualitative === 'fail')
        )
          reasons.push(
            'The current instructions did not establish the required behavior'
          );
        const cut = outcomes.find(({ variant }) => variant === 'cut');
        return {
          trial,
          outcomes,
          reasons,
          comparable,
          status: reasons.length
            ? 'inconclusive'
            : cut?.success === false || cut?.qualitative === 'fail'
              ? 'regression'
              : 'retained'
        };
      }
    );
    const comparable = trials.filter((trial) => trial.comparable).length;
    return {
      ...path,
      trials: { planned, comparable },
      outcomes: trials,
      status:
        !trials.length || trials.some(({ status }) => status === 'inconclusive')
          ? 'inconclusive'
          : trials.some(({ status }) => status === 'regression')
            ? 'regression'
            : 'retained',
      ...(graded?.lines.length && { grading: graded.lines })
    };
  } catch (error) {
    return {
      ...empty,
      status: 'inconclusive',
      reasons: [
        missingFile(error)
          ? 'No observations saved for the case'
          : String(error)
      ]
    };
  }
}

function readAvailableGrades(dir: string, comparison: Comparison) {
  try {
    return comparisonGrades(dir, comparison, join(dir, 'grades.json'));
  } catch (error) {
    if (!missingFile(error)) throw error;
    return undefined;
  }
}
