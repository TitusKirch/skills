#!/usr/bin/env node
// Single source of truth for the skill registry.
// Discovers skills from the filesystem (skills/<category>/<name>/SKILL.md
// frontmatter) and projects them into fourteen artifacts: README.md's table, each
// skills/<category>/README.md, .claude-plugin/plugin.json, skills.sh.json, the
// config contract mirrored into every skill that hosts it (and the resolver into
// every skill that names it), the author-authority block mirrored into every skill
// that reads third-party text, the check-command contract mirrored into every skill
// that runs the gate, the single-flight-lock spec mirrored into the two work-loop
// unit skills, the plan-presentation rule mirrored into every skill that presents a
// plan, the report-lead rule mirrored into every skill that ends in a report, the
// forge/host resolution rule mirrored into every skill that drives a forge, the
// decision-record contract mirrored into every skill that emits or applies one, the
// unit-result contract mirrored into every work-loop unit that ends in one, the
// requested-outcome rule mirrored into its carriers, and the recorded sizes in
// scripts/skill-sizes.json.
//
//   node scripts/gen-skills.ts           # rewrite whichever have drifted
//   node scripts/gen-skills.ts --check   # exit 1 if any is stale (CI)
//   node scripts/gen-skills.ts --check-tree # check artifacts and sizes without the integration budget
//   node scripts/gen-skills.ts --paths   # list SKILL.md paths (for scripts)
//   node scripts/gen-skills.ts --shared-config <new-directory>   # export the pilot
//   node scripts/gen-skills.ts --shared-guidance <new-directory> # export the inactive preview

import {
  readFileSync,
  writeFileSync,
  readdirSync,
  mkdirSync,
  rmSync,
  existsSync
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';
import { documentNames, syncDependencies } from './skill-dependencies.ts';
import { exportSharedConfig } from './shared-config-pilot.ts';
import { exportSharedGuidance } from './shared-guidance.ts';
import {
  coreName,
  exportStandalone,
  helperSources,
  sharedHelpers
} from './shared-work-helpers.ts';
import {
  SKILL_MD_LIMIT,
  parseSizes,
  sizeApprovals,
  sizeBaseline,
  sumSizes,
  type SizeTarget,
  type Sizes
} from './skill-size-baseline.ts';

import {
  exportCandidate,
  exportTrusted,
  fromRevision,
  installedSuites,
  legacySuites,
  regularInstallation,
  sizeReport,
  suites
} from './installed-skill-sizes.ts';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function readText(file: string): string {
  try {
    return readFileSync(file, 'utf8');
  } catch (err) {
    const error = err as NodeJS.ErrnoException;
    error.path ??= file;
    error.message = `${file}: ${error.message}`;
    throw error;
  }
}

// A snapshot belongs to one run: discovery and mirroring see the same documents,
// while the next run sees edits made since then. Only an absent file is optional.
class Documents {
  private contents = new Map<string, string | undefined>();

  read(file: string): string | undefined {
    if (!this.contents.has(file)) {
      try {
        this.contents.set(file, readText(file));
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
        this.contents.set(file, undefined);
      }
    }
    return this.contents.get(file);
  }
}

// Every path the generator touches, derived from one root. The root is an argument
// rather than a module constant because the artifacts are what needs checking, and
// checking them means letting a run produce them: a test points the whole generator
// at a fixture tree and lets it write there. Wired to a constant these functions can
// only ever be run against this repo, which is why none of them had a test.
export interface Paths {
  root: string;
  skills: string;
  readme: string;
  plugin: string;
  skillsSh: string;
  configBlock: string;
  authorityBlock: string;
  verifyBlock: string;
  journeyBlock: string;
  worklockBlock: string;
  planBlock: string;
  tldrBlock: string;
  forgeBlock: string;
  decisionBlock: string;
  resultBlock: string;
  outcomeBlock: string;
  recordsBlock: string;
  docsUrlBlock: string;
  resolver: string;
  worklock: string;
  verifyRun: string;
  workLoop: string;
  brand: string;
  schema: string;
  configSkill: string;
  sizes: string;
}

export function paths(root: string): Paths {
  return {
    root,
    skills: join(root, 'skills'),
    readme: join(root, 'README.md'),
    plugin: join(root, '.claude-plugin', 'plugin.json'),
    skillsSh: join(root, 'skills.sh.json'),
    configBlock: join(root, 'scripts', 'config-block.md'),
    authorityBlock: join(root, 'scripts', 'authority-block.md'),
    verifyBlock: join(root, 'scripts', 'verify-block.md'),
    journeyBlock: join(root, 'scripts', 'journey-block.md'),
    worklockBlock: join(root, 'scripts', 'worklock-block.md'),
    planBlock: join(root, 'scripts', 'plan-block.md'),
    tldrBlock: join(root, 'scripts', 'tldr-block.md'),
    forgeBlock: join(root, 'scripts', 'forge-block.md'),
    decisionBlock: join(root, 'scripts', 'decision-block.md'),
    resultBlock: join(root, 'scripts', 'result-block.md'),
    outcomeBlock: join(root, 'scripts', 'outcome-block.md'),
    recordsBlock: join(root, 'scripts', 'records-block.md'),
    docsUrlBlock: join(root, 'scripts', 'docs-url-block.md'),
    resolver: join(root, 'scripts', 'resolve-config.sh'),
    worklock: join(root, 'scripts', 'worklock.sh'),
    verifyRun: join(root, 'scripts', 'verify-run.sh'),
    workLoop: join(root, 'scripts', 'work-loop.sh'),
    brand: join(root, 'scripts', 'brand.py'),
    schema: join(root, 'tituskirch-skills.schema.json'),
    configSkill: join(root, 'skills', 'meta', 'update-tituskirch-skills'),
    sizes: join(root, 'scripts', 'skill-sizes.json')
  };
}

const START = '<!-- skills:start -->';
const END = '<!-- skills:end -->';
const NOTE =
  '<!-- Generated by `pnpm skills:sync` — edit skill frontmatter, not this table. -->';

// A tag, not an HTML comment: a SKILL.md is a prompt, so the block's boundary should be
// visible to the model reading it rather than hidden in a comment. It carries no
// attributes — provenance would have to name files the installed skill does not have.
// Matched by name, so an attribute added later cannot orphan a committed block.
const CONFIG_OPEN = '<skills-config>';
const CONFIG_OPEN_RE = /<skills-config\b[^>]*>/;
const CONFIG_END = '</skills-config>';

// The Agent Skills spec caps `description` at 1024 characters, and that cap is a cliff:
// a skill one character over is non-conformant, and nothing about writing a description
// makes its length visible. So the budget enforced here is the lower one — the house
// budget — leaving 64 characters of shoulder above it. That is roughly one trigger phrase
// plus its other-language variant, so the ordinary reason a description gets edited never
// has to be length-neutral, and going over is caught while the skill is still conformant.
const DESCRIPTION_CAP = 1024;
const DESCRIPTION_BUDGET = 960;

// Node runs this file directly by erasing the types, so only erasable syntax is
// available here: no enums, no namespaces, no parameter properties.
type Category = 'repo' | 'work' | 'docs' | 'meta';

export interface Skill {
  category: Category;
  dir: string;
  path: string;
  name: string;
  summary: string;
  frontmatter: { summary?: string; description?: string };
}

export interface Group {
  category: Category;
  title: string;
  description: string;
  skills: Skill[];
}

// Drift is compared on collapsed whitespace throughout: oxfmt rewraps the mirrored
// markdown and pads the generated tables, so a reflow must not read as a change while a
// reworded sentence still does. Defined once — three copies of this is where the
// artifacts would start disagreeing about what counts as drift.
// …for prose. Inside a fenced code block a line break is the end of a command: two shell
// lines run together are one broken command, and collapsing every newline made that read as
// "in sync". So a fence's lines are kept as lines, each without its trailing blanks.
const norm = (text: string) => {
  const out: string[] = [];
  let fence = '';
  let prose: string[] = [];
  const flush = () => {
    const joined = prose.join(' ').replace(/\s+/g, ' ').trim();
    if (joined) out.push(joined);
    prose = [];
  };
  for (const line of text.split('\n')) {
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (!fence && mark) {
      flush();
      fence = mark;
      out.push(line.trim());
    } else if (fence) {
      out.push(line.trimEnd());
      if (
        mark &&
        mark[0] === fence[0] &&
        mark.length >= fence.length &&
        line.trim() === mark
      )
        fence = '';
    } else prose.push(line);
  }
  flush();
  return out.join('\n');
};

/**
 * Where a mirrored block starts and ends in a document — or `null` where the document
 * carries none.
 *
 * A boundary is a line that holds the tag and nothing else. Looked for as a substring, a
 * sentence that merely mentioned the opening tag was taken for the block's start, and a
 * sync deleted everything from there to the closing tag. So the tag may stand in a document
 * exactly once, on a line of its own, opening before closing; anything else is refused
 * before a single file is written.
 */
export function boundaries(
  text: string,
  open: string | RegExp,
  end: string,
  where: string
): { from: number; to: number } | null {
  const name = typeof open === 'string' ? open : end.replace('</', '<');
  const lines = text.split('\n');
  const offsets: number[] = [];
  let offset = 0;
  for (const line of lines) {
    offsets.push(offset);
    offset += line.length + 1;
  }
  const isOpen = (line: string) =>
    typeof open === 'string'
      ? line.trim() === open
      : new RegExp(`^${open.source}$`).test(line.trim());
  const opens = lines.flatMap((line, at) => (isOpen(line) ? [at] : []));
  const ends = lines.flatMap((line, at) => (line.trim() === end ? [at] : []));
  const mentions = (needle: string | RegExp) =>
    typeof needle === 'string'
      ? text.split(needle).length - 1
      : (text.match(new RegExp(needle.source, 'g')) ?? []).length;
  if (mentions(open) === 0 && mentions(end) === 0) return null;
  const refuse = (why: string): never => {
    throw new Error(`${where}: ${why} — nothing was written`);
  };
  if (mentions(open) !== opens.length || mentions(end) !== ends.length)
    refuse(
      `${name} or ${end} stands inside a line of text; a tag is a block boundary wherever it stands, so name the block without its angle brackets`
    );
  if (opens.length !== 1 || ends.length !== 1)
    refuse(
      `${opens.length} × ${name} and ${ends.length} × ${end} — a block has one opening and one closing line`
    );
  if ((ends[0] as number) < (opens[0] as number))
    refuse(`${end} stands before ${name}`);
  return {
    from: offsets[opens[0] as number] as number,
    to:
      (offsets[ends[0] as number] as number) +
      (lines[ends[0] as number] as string).length
  };
}

export function parseFrontmatter(raw: string): Record<string, string> {
  // A checkout that converts line endings hands this a file whose every line ends in
  // CRLF. Read as it stood, the opening `---\n` never matched and the skill came back
  // with no metadata at all — which `--check` then reported as drift in every artifact.
  const match = raw.replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---/);
  const out: Record<string, string> = {};
  if (!match?.[1]) return out;
  // One level of nesting is understood: a key with no inline value (e.g.
  // `metadata:`) becomes the parent of the indented `child: value` lines that
  // follow, flattened to `metadata.child` — where the house `summary` now lives.
  let parent = '';
  for (const line of match[1].split('\n')) {
    let nested: RegExpMatchArray | null = null;
    if (parent) nested = line.match(/^\s+([A-Za-z][\w-]*):\s?(.*)$/);
    if (nested?.[2]) {
      out[`${parent}.${nested[1]}`] = nested[2].trim();
      continue;
    }
    const field = line.match(/^([A-Za-z][\w-]*):\s?(.*)$/);
    const [, key, value] = field ?? [];
    if (!key) continue;
    if (value) {
      out[key] = value.trim();
      parent = '';
    } else {
      parent = key;
    }
  }
  return out;
}

// Fallback when a skill has no `metadata.summary`: the first clause of `description`.
export function deriveSummary(description: string): string {
  const dash = description.search(/\s[—–]\s/);
  const period = description.search(/\.\s/);
  const stops = [dash, period === -1 ? -1 : period + 1].filter((i) => i > 0);
  let cut = stops.length
    ? description.slice(0, Math.min(...stops)).trim()
    : description.trim();
  if (cut.length > 120) {
    const head = cut.slice(0, 117);
    cut = `${head.slice(0, head.lastIndexOf(' '))}…`;
  }
  return cut;
}

// Skills are nested one level deep: skills/<category>/<skill>/SKILL.md. The
// filesystem owns membership — which skill sits in which category — and this
// table owns each category's display metadata and its order. Adding a skill
// means creating a directory; adding a category means one entry here.
const CATEGORIES: Record<Category, { title: string; description: string }> = {
  repo: {
    title: 'Repository & release',
    description:
      "Commits, pull requests, releases, dependency updates and whole upkeep passes — each driven by the repo's own conventions."
  },
  work: {
    title: 'Tracked work',
    description:
      'Issues, the two AI work loops (implement and review), handing work between sessions, and summarising or catching up on one.'
  },
  docs: {
    title: 'Docs & READMEs',
    description:
      'Generate and maintain project documentation, READMEs, agent instructions and terminal demos in the house style.'
  },
  meta: {
    title: 'Meta',
    description: 'Configure the skills themselves, per repo.'
  }
};

export function discoverSkills(p: Paths, documents = new Documents()): Skill[] {
  return readCatalog(p, documents, 'current');
}

// For the trusted size comparison, measure the target as it actually shipped.
// Its old role metadata is inert and still contributes bytes to its payload.
function readCatalog(
  p: Paths,
  documents: Documents,
  source: 'current' | 'baseline'
): Skill[] {
  const categories = readdirSync(p.skills, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

  const unknown = categories.filter((c) => !(c in CATEGORIES));
  if (unknown.length) {
    throw new Error(
      `skills/${unknown.join(', skills/')}: not a known category — add it to CATEGORIES in scripts/gen-skills.ts`
    );
  }

  // Category order comes from CATEGORIES; skills sort alphabetically within one.
  const skills = (Object.keys(CATEGORIES) as Category[])
    .filter((category) => categories.includes(category))
    .flatMap((category) =>
      readdirSync(join(p.skills, category), { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort()
        .map((dir): Skill | null => {
          const raw = documents.read(join(p.skills, category, dir, 'SKILL.md'));
          if (raw === undefined) return null;
          const fm = parseFrontmatter(raw);
          if (source === 'current' && 'metadata.worker-role' in fm)
            throw new Error(`${dir}: retire worker-role metadata`);
          const summary = fm['metadata.summary'];
          return {
            category,
            dir,
            path: `${category}/${dir}`,
            name: fm.name ?? dir,
            summary: summary ?? deriveSummary(fm.description ?? ''),
            frontmatter: {
              summary,
              description: fm.description
            }
          };
        })
        .filter((skill) => skill !== null)
    );

  // Every install path flattens the categories into one directory per client, so a name
  // is unique across all of them, and it is the folder's name — else the catalogue and
  // what a client can load disagree. Thrown, not linted: --paths feeds the linker too.
  const seen = new Map<string, string>();
  for (const skill of skills) {
    if (skill.name !== skill.dir) {
      throw new Error(
        `skills/${skill.path}/SKILL.md: name '${skill.name}' differs from its folder '${skill.dir}'`
      );
    }
    const other = seen.get(skill.name);
    if (other) {
      throw new Error(
        `skill name '${skill.name}' is taken twice: skills/${other} and skills/${skill.path} — every install path puts both at the same place`
      );
    }
    seen.set(skill.name, skill.path);
  }
  return skills;
}

// [{ category, title, description, skills: [...] }] in CATEGORIES order.
export function byCategory(skills: Skill[]): Group[] {
  return (
    Object.entries(CATEGORIES) as [Category, (typeof CATEGORIES)[Category]][]
  )
    .map(([category, meta]) => ({
      category,
      ...meta,
      skills: skills.filter((s) => s.category === category)
    }))
    .filter((group) => group.skills.length > 0);
}

export function renderTable(groups: Group[]): string {
  const sections = groups.flatMap((group) => [
    '',
    `### ${group.title}`,
    '',
    group.description,
    '',
    '| Skill | Description |',
    '| :-- | :-- |',
    ...group.skills.map(
      (s) => `| [\`${s.name}\`](skills/${s.path}/SKILL.md) | ${s.summary} |`
    )
  ]);
  return [START, NOTE, ...sections, END].join('\n');
}

// Parse the committed block semantically so oxfmt's column alignment and its
// table-padding never trip the drift check. Headings and rows both matter —
// a skill silently moving category has to register as drift — and so does the
// paragraph under each heading: it is a category's description, rendered from
// CATEGORIES, and one that is not compared keeps its old wording forever.
export function parseTable(block: string): string[] {
  const tokens: string[] = [];
  // Comments are not content, on one line or over several: take them out first.
  const visible = block.replace(/<!--[\s\S]*?-->/g, (comment) =>
    // The block's own markers and note stay where they are for the caller; only what
    // stands between a heading and its table matters here, and a comment there is dropped.
    comment.replace(/[^\n]/g, '')
  );
  let paragraph: string[] | null = null;
  const close = () => {
    if (paragraph?.length) tokens.push(`d\t${prose(paragraph.join(' '))}`);
    paragraph = null;
  };
  for (const line of visible.split('\n')) {
    const heading = line.match(/^###\s+(.*?)\s*$/);
    if (heading) {
      close();
      tokens.push(`h\t${heading[1]}`);
      paragraph = [];
      continue;
    }
    const row = line.match(
      /^\|\s*\[`([^`]+)`\]\(([^)]+)\)\s*\|\s*(.*?)\s*\|\s*$/
    );
    if (row) {
      close();
      tokens.push(`r\t${row[1]}\t${row[2]}\t${row[3]}`);
      continue;
    }
    const text = line.trim();
    if (text.startsWith('|')) close();
    // Everything visible between the heading and the table is the description — a second
    // sentence somebody added by hand is a change, not something to read past.
    else if (paragraph && text) paragraph.push(text);
  }
  close();
  return tokens;
}

/**
 * A description as it is compared: whitespace collapsed, and emphasis written one way. The
 * formatter turns `*word*` into `_word_`; compared literally, a description with emphasis
 * in its source set `skills:sync` and the formatter against each other for ever.
 */
const prose = (text: string) =>
  text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(
      /(?<![\w\\*])\*(?=[^\s*])([^*\n]+?)(?<=[^\s*])\*(?![\w*])/g,
      '_$1_'
    );

export function expectedTableTokens(groups: Group[]): string[] {
  return groups.flatMap((group) => [
    `h\t${group.title}`,
    `d\t${prose(group.description)}`,
    ...group.skills.map(
      (s) => `r\t${s.name}\tskills/${s.path}/SKILL.md\t${s.summary}`
    )
  ]);
}

export function syncReadme(p: Paths, groups: Group[], check: boolean): boolean {
  const content = readText(p.readme);
  const from = content.indexOf(START);
  const to = content.indexOf(END);
  if (from === -1 || to === -1) {
    throw new Error(`README.md is missing the ${START} / ${END} markers`);
  }
  const block = content.slice(from, to + END.length);
  const current = parseTable(block);
  const expected = expectedTableTokens(groups);
  const drift = JSON.stringify(current) !== JSON.stringify(expected);
  if (drift && !check) {
    writeFileSync(p.readme, content.replace(block, renderTable(groups)));
  }
  return drift;
}

// One README per category — the section landing a reader hits when they open
// skills/<category>/. Fully generated; edit skill frontmatter, not these.
export function renderCategoryReadme(group: Group): string {
  return `${[
    `<!-- Generated by \`pnpm skills:sync\` — edit skill frontmatter, not this file. -->`,
    '',
    `# ${group.title}`,
    '',
    group.description,
    '',
    ...group.skills.map(
      (s) => `- **[${s.name}](./${s.dir}/SKILL.md)** — ${s.summary}`
    ),
    '',
    `Back to [all skills](../README.md).`
  ].join('\n')}\n`;
}

export function syncCategoryReadmes(
  p: Paths,
  groups: Group[],
  check: boolean
): string[] {
  const stale: string[] = [];
  for (const group of groups) {
    const file = join(p.skills, group.category, 'README.md');
    const expected = renderCategoryReadme(group);
    let current = '';
    try {
      current = readText(file);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
      current = '';
    }
    if (norm(current) !== norm(expected)) {
      stale.push(`skills/${group.category}/README.md`);
      if (!check) writeFileSync(file, expected);
    }
  }
  return stale;
}

// Two artifacts are one key inside a JSON file the generator does not otherwise own, so
// the mechanic is shared and only the projection differs. Every other key in the file
// survives the rewrite — that is the whole reason this reads and re-serializes rather
// than writing the key's value out on its own.
function syncJsonKey(
  file: string,
  key: string,
  expected: unknown,
  check: boolean
): boolean {
  const data = JSON.parse(readText(file)) as Record<string, unknown>;
  const drift = JSON.stringify(data[key] ?? []) !== JSON.stringify(expected);
  if (drift && !check) {
    data[key] = expected;
    writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
  }
  return drift;
}

// skills.sh.json drives how skills.sh displays the collection. Projected from
// the same categories so the website grouping can never drift from the folders.
export function syncSkillsSh(
  p: Paths,
  groups: Group[],
  check: boolean
): boolean {
  return syncJsonKey(
    p.skillsSh,
    'groupings',
    groups.map((group) => ({
      title: group.title,
      description: group.description,
      skills: group.skills.map((s) => s.name)
    })),
    check
  );
}

// Installers read this list, so a core that is missing here is never installed.
function pluginCatalog(p: Paths, skills: Skill[]): string[] {
  const cores = join(p.root, 'cores');
  return [
    ...skills.map((s) => `./skills/${s.path}`),
    ...(existsSync(cores) ? readdirSync(cores).sort() : [])
      .filter((name) => existsSync(join(cores, name, 'SKILL.md')))
      .map((name) => `./cores/${name}`)
  ];
}

export function syncPlugin(p: Paths, skills: Skill[], check: boolean): boolean {
  return syncJsonKey(p.plugin, 'skills', pluginCatalog(p, skills), check);
}

// A skill can be installed on its own, so it must not link to another skill or to a
// file at the repo root — the link resolves to nothing on the installed copy. Anything
// shared is therefore mirrored *into* each skill and kept identical from here: the
// config contract as text between markers, and the resolver as a real file the skill
// can execute. A skill opts in by carrying the markers.
//
// The two opt-ins are separate, because the two things are: the contract is *prose*, and a
// skill that cannot run without a named sibling may read that sibling's copy instead of
// shipping one; the resolver is a file it *executes*, and no naming makes another folder's
// copy runnable. So the resolver follows the mention rather than the block — every block
// host names it (the block links it), plus the queue skills, which delegate the prose and
// still run the script. Keying it on the block alone would freeze their copy at whatever
// was last committed, drift-checked by nothing.
const RESOLVER_PATH = 'templates/resolve-config.sh';
// The work loops' lock follows the same rule for the same reason: it is a file a skill
// executes, so every skill that names it ships its own copy.
const WORKLOCK_PATH = 'templates/worklock.sh';
// …and so does the verification runner: the verify block names it, so every skill that
// carries the block ships the script the block tells its reader to run.
const VERIFY_RUN_PATH = 'templates/verify-run.sh';
// …and the work loops' fixed procedures, which the units and their queues run.
const WORK_LOOP_PATH = 'templates/work-loop.sh';
const BRAND_PATH = 'templates/brand.py';
// Split one canonical source into ordered sections with shared marker validation.
function sections(file: string, names: string[], read = readText): string[] {
  const raw = read(file);
  const markers = names.map((name) => `<!-- ${name} -->`);
  const offsets = markers.map((marker) => raw.indexOf(marker));
  for (const [index, offset] of offsets.entries()) {
    if (
      offset === -1 ||
      (index > 0 && offset <= (offsets[index - 1] as number))
    ) {
      throw new Error(`${file}: missing or misordered ${markers.join(' / ')}`);
    }
  }
  return offsets.map((offset, index) =>
    raw
      .slice(offset + (markers[index] as string).length, offsets[index + 1])
      .trim()
  );
}

interface Contract {
  label: string;
  variants: { open: string; end: string; body: string }[];
}

function variant(tag: string, body: string) {
  return { open: `<skills-${tag}>`, end: `</skills-${tag}>`, body };
}

function contracts(p: Paths, read = readText, legacy = false): Contract[] {
  const [full, reduced] = sections(
    p.authorityBlock,
    ['authority:full', 'authority:reduced'],
    read
  );
  const [base, install] = sections(
    p.verifyBlock,
    ['verify:base', 'verify:isolated'],
    read
  );
  const [result, review] = sections(
    p.resultBlock,
    ['result:body', 'result:review'],
    read
  );
  const example = /^```json\n([\s\S]*?)^```$/m.exec(result as string)?.[1];
  if (!example)
    throw new Error(`${p.resultBlock}: missing JSON result example`);
  const reviewExample = {
    ...JSON.parse(example),
    station: 'review',
    outcome: 'accepted',
    branch: 'ai/42-review-unit-result',
    pr: 'https://github.com/octo/app/pull/43'
  };
  // A size baseline from before the split has the first part only.
  const split = (read(p.worklockBlock) as string).includes(
    '<!-- worklock:coordination -->'
  );
  const [lock, coordination] = sections(
    p.worklockBlock,
    ['worklock:body', ...(split ? ['worklock:coordination'] : [])],
    read
  );
  return [
    {
      label: 'worklock',
      variants: [
        variant('worklock', lock as string),
        ...(split
          ? [variant('worklock-coordination', coordination as string)]
          : [])
      ]
    },
    {
      label: 'authority',
      variants: [
        variant('authority', full as string),
        variant('authority-reduced', reduced as string)
      ]
    },
    {
      label: 'verify',
      variants: [
        variant('verify', base as string),
        variant('verify-isolated', `${base}\n\n${install}`)
      ]
    },
    {
      label: 'result',
      variants: [
        variant('result', result as string),
        variant(
          'result-review',
          `${review}\n\n\`\`\`json\n${JSON.stringify(reviewExample, null, 2)}\n\`\`\``
        )
      ]
    },
    ...(
      [
        ['delivery', join(p.root, 'scripts', 'delivery-block.md')],
        ['journey', p.journeyBlock],
        ['plan', p.planBlock],
        ['tldr', p.tldrBlock],
        ['forge', p.forgeBlock],
        ['decision', p.decisionBlock],
        ['outcome', p.outcomeBlock],
        ['records', p.recordsBlock],
        ['docs-url', p.docsUrlBlock]
      ] as const
    )
      .filter(([label, file]) =>
        label === 'delivery'
          ? existsSync(file) ||
            existsSync(join(p.skills, 'work', 'deliver-issue'))
          : !legacy ||
            !['journey', 'outcome', 'records', 'docs-url'].includes(label)
      )
      .map(([label, file]) => ({
        label,
        variants: [
          variant(label, sections(file, [`${label}:body`], read)[0] as string)
        ]
      }))
  ];
}

export function instructionMirrors(p: Paths, read = readText, legacy = false) {
  return [
    {
      open: CONFIG_OPEN_RE,
      end: CONFIG_END,
      body: sections(p.configBlock, ['config:body'], read)[0]!
    },
    ...contracts(p, read, legacy).flatMap(({ variants }) => variants)
  ];
}

export function matchesInstructionMirror(
  text: string,
  mirror: ReturnType<typeof instructionMirrors>[number]
) {
  return (
    norm(text) ===
    norm(`${text.split('\n')[0]}\n\n${mirror.body}\n\n${mirror.end}`)
  );
}

// The mirrored block opens with a level-3 heading, so it belongs under "## Config".
// Placed anywhere else it silently reads as part of the preceding section — a queue
// skill's block landed under "## Workflow" and became its last step. Rewriting the
// block cannot fix where it sits, so placement is asserted rather than repaired.
export function assertPlacement(
  content: string,
  from: number,
  where: string
): void {
  const headings = content.slice(0, from).match(/^## .*$/gm);
  const under = headings ? headings[headings.length - 1] : null;
  if (under !== '## Config') {
    throw new Error(
      `${where}: <skills-config> sits under ${under ?? 'no heading'} — move it under a "## Config" heading`
    );
  }
}

function syncContracts(
  p: Paths,
  skills: Skill[],
  check: boolean,
  documents: Documents
): string[] {
  const stale: string[] = [];
  const config = sections(p.configBlock, ['config:body'])[0] as string;
  const expectedConfig = `${CONFIG_OPEN}\n\n${config}\n\n${CONFIG_END}`;
  const shipped = [
    {
      mention: RESOLVER_PATH,
      name: 'resolve-config.sh',
      source: p.resolver
    },
    { mention: WORKLOCK_PATH, name: 'worklock.sh', source: p.worklock },
    { mention: VERIFY_RUN_PATH, name: 'verify-run.sh', source: p.verifyRun },
    { mention: 'templates/landing.sh', name: 'landing.sh', source: p.workLoop },
    { mention: WORK_LOOP_PATH, name: 'work-loop.sh', source: p.workLoop },
    { mention: BRAND_PATH, name: 'brand.py', source: p.brand },
    {
      mention: 'templates/fetch-base.sh',
      name: 'fetch-base.sh',
      source: join(p.root, 'scripts', 'fetch-base.sh')
    },
    {
      mention: 'templates/worker-guard.py',
      name: 'worker-guard.py',
      source: join(p.root, 'scripts', 'worker-guard.py')
    }
  ];
  const mirrored = contracts(p);
  const core = join(p.root, 'cores', coreName);
  const coreFiles = new Map<string, string>();
  const entry = join(p.root, 'scripts', 'shared-helper-entry.sh');

  // Nothing is written until every document has been read and every boundary found: a
  // block whose boundaries are missing, doubled or out of order is refused, and a refusal
  // must not leave half the tree rewritten.
  const writes: (() => void)[] = [];

  for (const skill of skills) {
    const dir = join(p.skills, skill.path);
    const ships = new Set<string>();

    for (const name of documentNames) {
      const file = join(dir, name);
      const original = documents.read(file);
      if (original === undefined) continue;
      const where = `skills/${skill.path}/${name}`;
      let current = original;
      const config = boundaries(current, CONFIG_OPEN_RE, CONFIG_END, where);
      if (config) {
        assertPlacement(current, config.from, where);
        const next =
          current.slice(0, config.from) +
          expectedConfig +
          current.slice(config.to);
        if (norm(next) !== norm(current)) stale.push(`${where} config block`);
        current = next;
      }

      for (const contract of mirrored) {
        for (const v of contract.variants) {
          const at = boundaries(current, v.open, v.end, where);
          if (!at) continue;
          const next =
            current.slice(0, at.from) +
            `${v.open}\n\n${v.body}\n\n${v.end}` +
            current.slice(at.to);
          if (norm(next) !== norm(current))
            stale.push(`${where} ${contract.label} block`);
          current = next;
        }
      }

      if (norm(current) !== norm(original)) {
        const text = current;
        writes.push(() => writeFileSync(file, text));
      }
      // A newly mirrored block may introduce the mention in this run.
      for (const script of shipped)
        if (current.includes(script.mention)) ships.add(script.name);
    }

    const shared =
      documents.read(entry) === undefined ? [] : sharedHelpers(ships);
    for (const script of shipped) {
      const target = join(dir, 'templates', script.name);
      if (!ships.has(script.name)) {
        if (existsSync(target)) {
          stale.push(`skills/${skill.path}/templates/${script.name} (orphan)`);
          writes.push(() => rmSync(target));
        }
        continue;
      }
      const helper = shared.find((helper) => `${helper}.sh` === script.name);
      let body = helper ? documents.read(entry) : documents.read(script.source);
      if (body === undefined)
        throw new Error(`${script.source}: missing template source`);
      if (script.name === 'landing.sh') {
        // This consumer only runs landing. Keep the same argument parser,
        // resolver and guarded command without bundling unrelated queue verbs.
        const parts = [
          ...body.matchAll(/^# landing:begin\n([\s\S]*?)^# landing:end$/gm)
        ];
        if (parts.length !== 4) throw new Error('incomplete landing helper');
        body =
          '#!/bin/sh\n' +
          parts.map((part) => part[1]).join('') +
          '*) usage ;;\nesac\n';
      }
      if (documents.read(target) !== body) {
        stale.push(`skills/${skill.path}/templates/${script.name}`);
        writes.push(() => {
          mkdirSync(join(dir, 'templates'), { recursive: true });
          writeFileSync(target, body);
        });
      }
      if (helper) coreFiles.set(script.name, readText(script.source));
    }
  }
  if (coreFiles.size) {
    coreFiles.set(
      'capabilities.tsv',
      Object.keys(helperSources)
        .map((name) => `${name}\t${name}.sh\n`)
        .join('')
    );
    for (const [name, body] of coreFiles) {
      const target = join(core, name);
      if (documents.read(target) === body) continue;
      stale.push(`cores/${coreName}/${name}`);
      writes.push(() => {
        mkdirSync(core, { recursive: true });
        writeFileSync(target, body);
      });
    }
  }
  if (!check) for (const write of writes) write();
  return stale;
}

// The opt-in features a repo is offered. Which config keys count as one is marked in the
// schema itself — an `x-feature` annotation beside the key — and this projects those marks
// into the catalogue `update-tituskirch-skills` ships, so the skill can say what an
// installed version supports without fetching the schema, and a feature exists in exactly
// one place. The catalogue is versioned by the newest release among its features rather
// than by the package version: release-please bumps the package without running this
// generator, and a version read from there would leave every release PR drifted.
export interface Feature {
  id: string;
  key: string;
  summary: string;
  recommend: 'yes' | 'no';
  since: string;
}

export interface FeatureCatalogue {
  version: string;
  features: Feature[];
}

const FEATURE_ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const SEMVER = /^\d+\.\d+\.\d+$/;
const FEATURES_PATH = join('templates', 'features.json');

const compareVersions = (a: string, b: string): number => {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++)
    if ((x[i] as number) !== (y[i] as number))
      return (x[i] as number) - (y[i] as number);
  return 0;
};

type SchemaNode = Record<string, unknown>;

// The old guide contained a generated role matrix. Remove only a complete,
// uniquely delimited table on upgrade. Preserve adjoining hand-written text.
function retireRoleTable(
  p: Paths,
  check: boolean,
  documents: Documents
): boolean {
  const guide = join(
    p.root,
    'docs',
    '8.configure-and-check',
    '1.update-tituskirch-skills.md'
  );
  const doc = documents.read(guide);
  if (doc === undefined) return false;
  const at = boundaries(
    doc,
    '<!-- worker-roles:start -->',
    '<!-- worker-roles:end -->',
    guide
  );
  if (!at) return false;
  if (!check)
    writeFileSync(
      guide,
      doc.slice(0, at.from) + doc.slice(at.to).replace(/^\n\n?/, '')
    );
  return true;
}

export function featureCatalogue(schema: SchemaNode): FeatureCatalogue {
  const defs = (schema.$defs ?? {}) as Record<string, SchemaNode>;
  const found = new Map<string, Feature>();
  const byId = new Map<string, string>();

  const resolve = (node: SchemaNode): SchemaNode => {
    const ref = node.$ref;
    if (typeof ref !== 'string' || !ref.startsWith('#/$defs/')) return node;
    return defs[ref.slice('#/$defs/'.length)] ?? node;
  };

  const record = (key: string, raw: unknown) => {
    if (found.has(key)) return;
    const mark = (raw ?? {}) as Partial<Feature>;
    const fault = (what: string) => {
      throw new Error(`schema: ${key} carries an x-feature mark ${what}`);
    };
    if (typeof mark.id !== 'string' || !FEATURE_ID.test(mark.id))
      fault('without a kebab-case id');
    if (typeof mark.summary !== 'string' || !mark.summary.trim())
      fault('without a summary sentence');
    if (mark.recommend !== 'yes' && mark.recommend !== 'no')
      fault('whose recommend is neither "yes" nor "no"');
    if (typeof mark.since !== 'string' || !SEMVER.test(mark.since))
      fault('whose since is not a release version');
    const id = mark.id as string;
    const other = byId.get(id);
    if (other)
      throw new Error(
        `schema: ${key} and ${other} both claim the feature id ${id}`
      );
    byId.set(id, key);
    found.set(key, {
      id,
      key,
      summary: mark.summary as string,
      recommend: mark.recommend as 'yes' | 'no',
      since: mark.since as string
    });
  };

  // Walks the shapes a config can take, from the root properties down. Combinators are
  // looked through rather than followed as keys, and each `$def` is entered once per
  // path so a shape that references itself cannot loop.
  const walk = (node: SchemaNode, path: string[], seen: Set<string>) => {
    const ref = node.$ref;
    if (typeof ref === 'string') {
      if (seen.has(ref)) return;
      seen = new Set(seen).add(ref);
    }
    const target = resolve(node);
    for (const combinator of ['oneOf', 'anyOf', 'allOf'])
      for (const branch of (target[combinator] ?? []) as SchemaNode[])
        walk(branch, path, seen);
    const props = (target.properties ?? {}) as Record<string, SchemaNode>;
    for (const [name, child] of Object.entries(props)) {
      const key = [...path, name];
      if ('x-feature' in child) record(key.join('.'), child['x-feature']);
      walk(child, key, seen);
    }
  };

  const root = (schema.properties ?? {}) as Record<string, SchemaNode>;
  for (const [name, child] of Object.entries(root)) {
    // A profile overlays the same shapes; its keys are the root's, never features of
    // their own.
    if (name === 'profiles') continue;
    if ('x-feature' in child) record(name, child['x-feature']);
    walk(child, [name], new Set());
  }

  // Code-unit order, not locale order: the file is compared byte for byte, and a
  // collation that differs between machines would read as drift.
  const features = [...found.values()].sort((a, b) =>
    a.key < b.key ? -1 : a.key > b.key ? 1 : 0
  );
  const version = features
    .map((f) => f.since)
    .reduce((a, b) => (compareVersions(a, b) >= 0 ? a : b), '0.0.0');
  return { version, features };
}

function syncFeatures(
  p: Paths,
  check: boolean,
  documents: Documents
): string[] {
  if (!existsSync(join(p.configSkill, 'SKILL.md'))) return [];
  const schema = JSON.parse(readText(p.schema)) as SchemaNode;
  const expected = `${JSON.stringify(featureCatalogue(schema), null, 2)}\n`;
  const target = join(p.configSkill, FEATURES_PATH);
  if (documents.read(target) === expected) return [];
  if (!check) {
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, expected);
  }
  return ['skills/meta/update-tituskirch-skills/templates/features.json'];
}

// The spec recommends a SKILL.md under 5,000 tokens, because it is loaded whole on every
// trigger. Four bytes per token is the estimate.
const bytes = (text: string) => Buffer.byteLength(text, 'utf8');

function countMarkdown(
  name: string,
  text: string,
  tags: ReturnType<typeof instructionMirrors>
) {
  text = text.replace(/\r\n/g, '\n');
  if (documentNames.includes(name))
    for (const { open, end } of tags) {
      const at = boundaries(text, open, end, name);
      if (at) text = text.slice(0, at.from) + text.slice(at.to);
    }
  return bytes(text);
}

export function countInstructionBytes(p: Paths, file: string, text: string) {
  return countMarkdown(file.split('/').at(-1)!, text, instructionMirrors(p));
}

export function instructionSizes(p: Paths) {
  const documents = new Documents();
  return measure(p, discoverSkills(p, documents), documents);
}

// The text a skill is charged for: its own, without the blocks mirrored into it, which are
// charged once at their source. CRLF counts as LF, so a checkout cannot change a size.
function measure(
  p: Paths,
  skills: Skill[],
  documents: Documents,
  legacy = false
): Pick<Sizes, 'blocks' | 'skills'> {
  const tags = instructionMirrors(p, readText, legacy);
  const counted = (file: string, name: string) =>
    countMarkdown(name, documents.read(file) as string, tags);
  const scripts = dirname(p.sizes);
  return {
    blocks: Object.fromEntries(
      readdirSync(scripts)
        .filter((name) => name.endsWith('-block.md'))
        .sort()
        .map((name) => [name, counted(join(scripts, name), name)])
    ),
    skills: Object.fromEntries(
      skills.map((skill) => {
        const dir = join(p.skills, skill.path);
        const markdown = readdirSync(dir, { recursive: true, encoding: 'utf8' })
          .filter(
            (name) => /\.(md|markdown)$/.test(name) && !/^evals[\\/]/.test(name)
          )
          .map((name) => counted(join(dir, name), name))
          .reduce((sum, size) => sum + size, 0);
        return [
          skill.path,
          { skillMd: counted(join(dir, 'SKILL.md'), 'SKILL.md'), markdown }
        ];
      })
    )
  };
}

function measuredTarget(root: string, baseline: SizeTarget) {
  return fromRevision(root, baseline.revision, (snapshot) => {
    const source = paths(snapshot);
    const documents = new Documents();
    const catalog = readCatalog(source, documents, 'baseline');
    const measured = measure(source, catalog, documents, baseline.preManifest);
    const entries = (ledger: Pick<Sizes, 'blocks' | 'skills'>) =>
      JSON.stringify([
        Object.entries(ledger.blocks).sort(),
        Object.entries(ledger.skills).sort()
      ]);
    if (entries(measured) !== entries(baseline.ledger))
      throw new Error('trusted source measurements disagree with the ledger');
    const declared = JSON.parse(readText(source.plugin)).skills;
    if (
      JSON.stringify(declared) !==
      JSON.stringify(pluginCatalog(source, catalog))
    )
      throw new Error('trusted plugin skill catalog disagrees with the source');
    return baseline.preManifest
      ? legacySuites(source, catalog)
      : installedSuites(source, catalog, exportTrusted);
  });
}

function installationBudgets(
  root: string,
  p: Paths,
  skills: Skill[],
  baseline: ReturnType<typeof sizeBaseline>,
  recorded: Sizes,
  problems: string[]
) {
  const target = measuredTarget(root, baseline);
  if (!baseline.installations)
    return {
      budgets: target,
      references: { standalone: baseline.revision, shared: baseline.revision }
    };

  // Keep the original release's two comparable measurements. Its single
  // catalog includes the provider once in today's regular installation.
  const before = target.standalone.total;
  const after = regularInstallation(p, skills).total;
  if (after > before)
    problems.push(
      `regular installation is ${after - before} bytes over ${before} at ${baseline.revision}`
    );
  const source = sumSizes(recorded);
  const limit = sumSizes(baseline.ledger);
  if (source > limit)
    problems.push(
      `source measurements are ${source - limit} bytes over ${limit} at ${baseline.revision}`
    );

  const checkpoints = baseline.installations.map((item) => ({
    revision: item.revision,
    suites: measuredTarget(root, item)
  }));
  const strictest = (variant: (typeof suites)[number]) =>
    checkpoints.reduce((a, b) =>
      a.suites[variant].total <= b.suites[variant].total ? a : b
    );
  const standalone = strictest('standalone');
  const shared = strictest('shared');
  const references = {
    standalone: standalone.revision,
    shared: shared.revision
  };
  return {
    budgets: {
      standalone: standalone.suites.standalone,
      shared: shared.suites.shared
    },
    references,
    migration: {
      regular: { before, after, delta: after - before },
      source: { before: limit, after: source },
      revisions: checkpoints.map((item) => item.revision),
      references
    }
  };
}

function syncSizes(
  p: Paths,
  skills: Skill[],
  check: boolean,
  baseline: ReturnType<typeof sizeBaseline> | undefined,
  recorded: Sizes
): { stale: string[]; problems: string[] } {
  const actual = measure(p, skills, new Documents());
  const problems: string[] = [];
  const aboveLimit: Sizes['aboveLimit'] = {};
  const targets = baseline ? [baseline, ...(baseline.installations ?? [])] : [];
  for (const [path, { skillMd }] of Object.entries(actual.skills)) {
    if (skillMd < SKILL_MD_LIMIT) continue;
    aboveLimit[path] = skillMd;
    const ceiling = Math.min(
      ...targets.map(({ ledger }) => ledger.aboveLimit[path] ?? 0)
    );
    if (baseline && skillMd > ceiling)
      problems.push(
        `skills/${path}/SKILL.md is ${skillMd} counted bytes — ${
          ceiling === 0
            ? `a SKILL.md stays under ${SKILL_MD_LIMIT}`
            : `over ${SKILL_MD_LIMIT} it may only shrink, from ${ceiling}`
        }`
      );
  }
  const next = { aboveLimit, ...actual };
  const drift = JSON.stringify(next) !== JSON.stringify(recorded);
  if (drift && !check && !problems.length)
    writeFileSync(p.sizes, `${JSON.stringify(next, null, 2)}\n`);
  return { stale: drift ? ['scripts/skill-sizes.json'] : [], problems };
}

// Description limits and YAML punctuation are stricter than our discovery parser.
export function lintFrontmatter(skills: Skill[]): string[] {
  const problems: string[] = [];
  for (const skill of skills) {
    // Length is checked on the raw value, quoted or not: a quoted description counts its
    // two quotes, which errs two characters strict rather than two characters lax.
    const description = skill.frontmatter.description;
    if (description && description.length > DESCRIPTION_BUDGET) {
      problems.push(
        `${skill.path}: \`description\` is ${description.length} chars — over the ${DESCRIPTION_BUDGET} house budget (spec cap ${DESCRIPTION_CAP}); trim it, so the next edit does not have to be length-neutral`
      );
    }

    for (const field of ['summary', 'description'] as const) {
      const value = skill.frontmatter[field];
      // A YAML block scalar is valid YAML that this line parser reads as the indicator alone,
      // so the catalogue would carry `>-` where a client reads the text. Every form of the
      // header counts: `>`, `|`, a chomping sign, an indentation digit, either order (`>2-`).
      if (
        value &&
        /^[>|](?:[+-]?[1-9]?|[1-9]?[+-]?)(?:\s+#.*)?$/.test(value.trim())
      ) {
        problems.push(
          `${skill.path}: \`${field}\` is a YAML block scalar (${value.trim()}) — write it on one line, the house form the generator reads`
        );
        continue;
      }
      if (!value || /^['"]/.test(value.trim())) continue;
      if (value.includes(': ')) {
        problems.push(
          `${skill.path}: \`${field}\` contains ": " (colon+space) — use " — " instead, else skills.sh drops the skill`
        );
      }
      if (value.includes(' #')) {
        problems.push(
          `${skill.path}: \`${field}\` contains " #" (space+hash) — YAML reads it as a comment`
        );
      }
    }
  }
  return problems;
}

// One run, as a value: the exit code and the two streams, returned rather than written.
// Everything a run decides — which mode, which artifacts drifted, what the operator is
// told — is then assertable without spawning a process or capturing stdout, and the
// process boundary below stays the only place that talks to the OS.
export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

export function main(
  argv: string[],
  root: string = ROOT,
  env: Readonly<Record<string, string | undefined>> = {}
): RunResult {
  const mode = argv[0] ?? '--write';
  if (
    mode === '--shared-config' ||
    mode === '--standalone' ||
    mode === '--shared-guidance'
  ) {
    const output = argv[1];
    if (!output || argv.length !== 2)
      return {
        code: 2,
        stdout: '',
        stderr: `usage: ${mode} <new-directory>\n`
      };
    // Export needs a synced source tree. CI checks the integration budget on the candidate.
    const checked = main(['--check-tree'], root, env);
    if (checked.code !== 0) return checked;
    const p = paths(root);
    const exportDistribution =
      mode === '--shared-guidance'
        ? exportSharedGuidance
        : mode === '--standalone'
          ? exportStandalone
          : exportSharedConfig;
    try {
      exportDistribution(p, discoverSkills(p), output);
    } catch (error) {
      return { code: 1, stdout: '', stderr: `${(error as Error).message}\n` };
    }
    return {
      code: 0,
      stdout: `Distribution exported to ${output}\n`,
      stderr: ''
    };
  }
  const checkTreeOnly = mode === '--check-tree';
  const report = mode === '--size-report';
  const check = checkTreeOnly || mode === '--check' || report;
  if (mode !== '--paths' && !check && mode !== '--write') {
    return { code: 2, stdout: '', stderr: `unknown mode: ${mode}\n` };
  }

  const p = paths(root);
  const documents = new Documents();
  const skills = discoverSkills(p, documents);

  if (mode === '--paths') {
    const lines = skills.map((skill) => `skills/${skill.path}/SKILL.md\n`);
    return { code: 0, stdout: lines.join(''), stderr: '' };
  }

  const groups = byCategory(skills);

  const problems = lintFrontmatter(skills);
  if (problems.length) {
    return {
      code: 1,
      stdout: '',
      stderr: `skill frontmatter invalid:\n${problems.map((x) => `  - ${x}`).join('\n')}\n`
    };
  }

  let baseline: ReturnType<typeof sizeBaseline> | undefined;
  let recorded: Sizes;
  try {
    if (!checkTreeOnly) baseline = sizeBaseline(root, env);
    recorded = parseSizes(readText(p.sizes));
  } catch (error) {
    return { code: 1, stdout: '', stderr: `${(error as Error).message}\n` };
  }

  const stale: string[] = [];
  if (syncReadme(p, groups, check)) stale.push('README.md table');
  if (syncPlugin(p, skills, check)) stale.push('plugin.json skills array');
  if (syncSkillsSh(p, groups, check)) stale.push('skills.sh.json groupings');
  stale.push(...syncCategoryReadmes(p, groups, check));
  if (retireRoleTable(p, check, documents)) stale.push('retired role table');
  stale.push(...syncContracts(p, skills, check, documents));
  stale.push(
    ...syncDependencies(p, skills, check, (file) => documents.read(file))
  );
  stale.push(...syncFeatures(p, check, documents));

  const sizes = syncSizes(p, skills, check, baseline, recorded);
  stale.push(...sizes.stale);
  let reportOutput: string | undefined;
  if (check && baseline && !stale.length && !sizes.problems.length) {
    try {
      const candidate = installedSuites(p, skills, exportCandidate);
      const { budgets, references, migration } = installationBudgets(
        root,
        p,
        skills,
        baseline,
        recorded,
        sizes.problems
      );
      const grants = sizeApprovals(
        root,
        baseline.revision,
        env.SKILL_SIZE_EVIDENCE
      );
      for (const variant of suites) {
        const was = budgets[variant].total;
        const now = candidate[variant].total;
        if (now > was && now - was !== grants.get(variant))
          sizes.problems.push(
            `${variant} suite installs ${now} bytes, ${now - was} bytes over ${was} at ${references[variant]}`
          );
      }
      if (report)
        reportOutput =
          JSON.stringify(
            {
              target: baseline.revision,
              migration,
              suites: sizeReport(budgets, candidate)
            },
            null,
            2
          ) + '\n';
    } catch (error) {
      return { code: 1, stdout: '', stderr: `${(error as Error).message}\n` };
    }
  }
  const overSize = sizes.problems.length
    ? `skill sizes over budget:\n${sizes.problems.map((x) => `  - ${x}`).join('\n')}\ncut as much in the same change — skills/README.md, "Size", says how\n`
    : '';

  if (check && stale.length) {
    return {
      code: 1,
      stdout: '',
      stderr: `skills registry out of sync: ${stale.join(', ')}\nrun \`pnpm skills:sync\`\n${overSize}`
    };
  }

  let state = 'already in sync';
  if (check) state = 'in sync';
  else if (stale.length) state = `updated ${stale.join(', ')}`;
  return {
    code: overSize ? 1 : 0,
    stdout:
      reportOutput ?? `skills registry ${state} (${skills.length} skills)\n`,
    stderr: overSize
  };
}

// The process boundary, and the whole of it. Importing this file runs no I/O.
if (import.meta.main) {
  const result = main(process.argv.slice(2), ROOT, process.env);
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  process.exit(result.code);
}
