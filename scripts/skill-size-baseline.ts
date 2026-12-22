import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { relative, sep } from 'node:path';

const LEDGER = 'scripts/skill-sizes.json';
const GITHUB_REPO = 'TitusKirch/skills';
const ISSUE_API = `https://api.github.com/repos/${GITHUB_REPO}/issues`;
export const SKILL_MD_LIMIT = 20_000;

export interface Sizes {
  total?: number;
  aboveLimit: Record<string, number>;
  blocks: Record<string, number>;
  skills: Record<string, { skillMd: number; markdown: number }>;
}

const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const size = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const sizes = (value: unknown): value is Record<string, number> =>
  object(value) && Object.values(value).every(size);

export function parseSizes(text: string): Sizes {
  const value: unknown = JSON.parse(text);
  if (
    !object(value) ||
    !sizes(value.aboveLimit) ||
    !sizes(value.blocks) ||
    !object(value.skills) ||
    !Object.values(value.skills).every(
      (entry) =>
        object(entry) &&
        size(entry.skillMd) &&
        size(entry.markdown) &&
        entry.skillMd <= entry.markdown
    ) ||
    (Object.hasOwn(value, 'total') && !size(value.total))
  )
    throw new Error('invalid size ledger entries');
  return value as unknown as Sizes;
}

export function sumSizes({ blocks, skills }: Pick<Sizes, 'blocks' | 'skills'>) {
  const total = [
    ...Object.values(blocks),
    ...Object.values(skills).map(({ markdown }) => markdown)
  ].reduce((sum, bytes) => sum + bytes, 0);
  if (!size(total)) throw new Error('invalid sum of ledger entries');
  return total;
}

type Env = Readonly<Record<string, string | undefined>>;

function git(root: string, ...args: string[]) {
  return execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe']
  }).trim();
}

const isSha = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[a-f0-9]{40}$/.test(value) &&
  !/^0+$/.test(value);

function contains(root: string, ancestor: string, descendant: string) {
  return (
    spawnSync('git', ['merge-base', '--is-ancestor', ancestor, descendant], {
      cwd: root
    }).status === 0
  );
}

function verifyBranch(root: string, branch: string, revision: string) {
  const ref = `refs/remotes/origin/${branch}`;
  git(root, 'check-ref-format', ref);
  if (!contains(root, revision, ref))
    throw new Error(
      `target ${revision} is not in the fetched history of ${ref}`
    );
}

export interface SizeTarget {
  ledger: Sizes;
  revision: string;
  preManifest: boolean;
}

interface Baseline extends SizeTarget {
  installations?: SizeTarget[];
}

function readTarget(root: string, revision: string): SizeTarget {
  const ledger = parseSizes(git(root, 'show', `${revision}:${LEDGER}`));
  const total = sumSizes(ledger);
  if (ledger.total !== undefined && ledger.total !== total)
    throw new Error(
      `legacy total ${ledger.total} disagrees with recorded sum ${total}`
    );
  const ceilings = Object.entries(ledger.skills).filter(
    ([, { skillMd }]) => skillMd >= SKILL_MD_LIMIT
  );
  if (
    ceilings.length !== Object.keys(ledger.aboveLimit).length ||
    ceilings.some(([path, { skillMd }]) => ledger.aboveLimit[path] !== skillMd)
  )
    throw new Error('inconsistent aboveLimit entries');
  const preManifest =
    ledger.total !== undefined &&
    !git(
      root,
      'ls-tree',
      '--name-only',
      revision,
      'scripts/skill-dependencies.ts'
    );
  return { ledger, revision, preManifest };
}

// The last single-catalog release predates the two exports. Bound them by
// both the input to the first installed-size check and the last incorporated
// dev state before this change. Neither can be the submitted head.
function installedTargets(root: string, release: string, head: string) {
  const common = git(
    root,
    'merge-base',
    '--all',
    'refs/remotes/origin/dev',
    head
  );
  if (!isSha(common))
    throw new Error('ambiguous dev history for size migration');
  // CI passes the dev parent. Local verification may be on that commit
  // or on the same two-parent merge that CI checks.
  const submitted =
    common === head ||
    git(root, 'show', '-s', '--format=%P', head) === `${release} ${common}`;
  const prior = submitted ? git(root, 'rev-parse', common + '^1') : common;
  const activation = git(
    root,
    'log',
    '--first-parent',
    '--format=%H',
    '--diff-filter=A',
    `${release}..${prior}`,
    '--',
    'scripts/installed-skill-sizes.ts'
  );
  if (!isSha(activation))
    throw new Error(
      'missing or ambiguous introduction of installed size checks'
    );
  const first = git(root, 'rev-parse', activation + '^1');
  if (!contains(root, release, first))
    throw new Error('installed size history does not descend from the release');
  const checkpoints = [readTarget(root, first), readTarget(root, prior)];
  // Working edits on a published tip must also keep any savings from that
  // tip. Local files can only tighten the comparison, never replace a limit.
  if (
    common === head &&
    git(
      root,
      'status',
      '--porcelain',
      '--',
      'skills',
      'cores',
      'scripts',
      '.claude-plugin/plugin.json'
    )
  )
    checkpoints.push(readTarget(root, common));
  if (checkpoints.some(({ preManifest }) => preManifest))
    throw new Error('installed size checkpoint predates dependency manifests');
  return checkpoints;
}

export function sizeBaseline(root: string, env: Env): Baseline {
  const target = env.SKILL_SIZE_TARGET ?? 'dev';
  let expected = `refs/remotes/origin/${target}`;
  try {
    const candidate = git(root, 'rev-parse', 'HEAD');
    if (!['dev', 'main'].includes(target))
      throw new Error('SKILL_SIZE_TARGET must be dev or main');

    let toMain = target === 'main';
    let promotion = candidate;
    if (env.GITHUB_ACTIONS === 'true') {
      toMain = false;
      expected = `GitHub ${env.GITHUB_EVENT_NAME ?? 'event'} baseline`;
      if (!env.GITHUB_EVENT_PATH) throw new Error('missing event payload');
      if (!isSha(env.GITHUB_SHA) || candidate !== env.GITHUB_SHA)
        throw new Error('checkout does not match the GitHub candidate SHA');
      if (git(root, 'status', '--porcelain'))
        throw new Error('GitHub candidate checkout has local changes');

      const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
      if (env.GITHUB_EVENT_NAME === 'pull_request') {
        const pr = event.pull_request;
        const base = pr?.base;
        const head = pr?.head;
        const trunk = pr?.stack?.base;
        if (
          !isSha(base?.sha) ||
          !isSha(head?.sha) ||
          typeof base.ref !== 'string' ||
          !['dev', 'main'].includes(pr.stack == null ? base.ref : trunk?.ref) ||
          (pr.stack != null && !isSha(trunk?.sha))
        )
          throw new Error('invalid pull request base or head');
        const [targetParent, headParent, ...otherParents] = git(
          root,
          'show',
          '-s',
          '--format=%P',
          candidate
        ).split(' ');
        if (
          !isSha(targetParent) ||
          headParent !== head.sha ||
          otherParents.length
        )
          throw new Error('pull request merge candidate has different parents');
        expected = targetParent;
        verifyBranch(root, base.ref, targetParent);
        if (!contains(root, base.sha, targetParent))
          throw new Error(
            'pull request event base is not in the target parent history'
          );
        toMain = (trunk ?? base).ref === 'main';
        promotion =
          !trunk &&
          base.ref === 'main' &&
          head.ref === 'dev' &&
          Number.isSafeInteger(base.repo?.id) &&
          base.repo.id > 0 &&
          base.repo.id === head.repo?.id
            ? head.sha
            : '';
        if (trunk) {
          verifyBranch(root, trunk.ref, trunk.sha);
          if (trunk.ref !== base.ref) {
            // The lower layer can carry growth, so use the trusted trunk fork point.
            const shared = git(
              root,
              'merge-base',
              '--all',
              trunk.sha,
              targetParent
            );
            if (!isSha(shared))
              throw new Error('ambiguous stack trunk baseline');
            expected = shared;
          }
        }
      } else if (
        env.GITHUB_EVENT_NAME === 'push' &&
        event.ref === 'refs/heads/dev'
      ) {
        if (!isSha(event.before) || event.after !== candidate)
          throw new Error('invalid dev push endpoints');
        expected = event.before;
      } else if (env.GITHUB_EVENT_NAME === 'merge_group') {
        const group = event.merge_group;
        if (
          event.action !== 'checks_requested' ||
          group?.base_ref !== 'refs/heads/dev' ||
          !isSha(group.base_sha) ||
          !isSha(group.head_sha) ||
          group.head_sha !== candidate ||
          group.base_sha === candidate ||
          typeof group.head_ref !== 'string' ||
          !group.head_ref.startsWith('refs/heads/gh-readonly-queue/dev/') ||
          group.head_ref !== env.GITHUB_REF
        )
          throw new Error('invalid dev merge group endpoints');
        git(root, 'check-ref-format', group.head_ref);
        expected = group.base_sha;
        verifyBranch(root, 'dev', expected);
      } else {
        throw new Error('unsupported GitHub event');
      }
    }

    const revision = git(root, 'rev-parse', '--verify', `${expected}^{commit}`);
    if (!contains(root, revision, candidate))
      throw new Error(
        'candidate does not contain the integration target or pre-push commit'
      );

    const baseline = readTarget(root, revision);
    if (toMain && baseline.preManifest) {
      if (!promotion)
        throw new Error(
          'an old main catalog requires a same-repository dev promotion'
        );
      if (env.GITHUB_ACTIONS === 'true') verifyBranch(root, 'dev', promotion);
      return {
        ...baseline,
        installations: installedTargets(root, revision, promotion)
      };
    }
    return baseline;
  } catch (error) {
    throw new Error(
      `Cannot verify skill size baseline at ${expected}: ${(error as Error).message}\n` +
        'Fetch the trusted integration ref and its history, then verify the exact candidate. ' +
        'An initial ledger requires a maintainer-approved baseline on the integration branch.'
    );
  }
}

export type ReadApprovalComment = (url: string) => unknown;

const readGitHubComment: ReadApprovalComment = (url) =>
  JSON.parse(
    execFileSync(
      'curl',
      ['-q', '--fail', '--silent', '--max-time', '15', url],
      {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe']
      }
    )
  );

function isOwnerApproval(
  readComment: ReadApprovalComment,
  issue: string,
  id: string,
  grant: string
): boolean {
  let comment: unknown;
  try {
    comment = readComment(`${ISSUE_API}/comments/${id}`);
  } catch {
    return false;
  }
  return (
    object(comment) &&
    String(comment.id) === id &&
    comment.issue_url === `${ISSUE_API}/${issue}` &&
    comment.html_url ===
      `https://github.com/${GITHUB_REPO}/issues/${issue}#issuecomment-${id}` &&
    comment.author_association === 'OWNER' &&
    object(comment.user) &&
    comment.user.type === 'User' &&
    comment.performed_via_github_app === null &&
    typeof comment.created_at === 'string' &&
    comment.updated_at === comment.created_at &&
    typeof comment.body === 'string' &&
    comment.body.trim() === `Skill-Size-Approval: ${grant}`
  );
}

const scopes = ['standalone', 'shared'] as const;
type Scope = (typeof scopes)[number];
type Grant = {
  text: string;
  scope: Scope;
  bytes: number;
  issue: string;
  comment: string;
};
type Evidence = { version: 1; target: string; tree: string; grants: Grant[] };

function requestedApprovals(root: string, target: string): Evidence {
  const tree = git(root, 'rev-parse', 'HEAD^{tree}');
  const evidence: Evidence = { version: 1, target, tree, grants: [] };
  if (git(root, 'status', '--porcelain')) return evidence;

  const format = '%P%n%T%n%(trailers:key=Skill-Size-Approval,valueonly)';
  const [parent, baselineTree, ...trailers] = git(
    root,
    'show',
    '-s',
    `--format=${format}`,
    target
  ).split('\n');
  if (
    !trailers.length ||
    !isSha(parent) ||
    baselineTree !== git(root, 'rev-parse', `${parent}^{tree}`)
  )
    return evidence;

  for (const trailer of trailers) {
    const match =
      /^(#(?<issue>[1-9]\d*) (?<base>[a-f0-9]{40}) (?<tree>[a-f0-9]{40}) (?<scope>standalone|shared) \+(?<bytes>[1-9]\d*)) (?<comment>[1-9]\d*)$/.exec(
        trailer
      );
    const fields = match?.groups;
    if (
      !fields ||
      fields.base !== parent ||
      fields.tree !== tree ||
      !size(Number(fields.bytes)) ||
      evidence.grants.some(({ scope }) => scope === fields.scope)
    ) {
      throw new Error(
        `Invalid skill size grant on target ${target} for tree ${tree}`
      );
    }
    evidence.grants.push({
      text: match[1]!,
      scope: fields.scope as Scope,
      bytes: Number(fields.bytes),
      issue: fields.issue!,
      comment: fields.comment!
    });
  }
  return evidence;
}

/** Run from trusted tooling, before the candidate's offline check. */
export function authenticateSizeApprovals(
  root: string,
  target: string,
  readComment: ReadApprovalComment = readGitHubComment
): Evidence {
  const evidence = requestedApprovals(root, target);
  for (const { issue, comment, text } of evidence.grants)
    if (!isOwnerApproval(readComment, issue, comment, text))
      throw new Error(
        `Could not authenticate skill size approval #${issue} comment ${comment}`
      );
  return evidence;
}

export function sizeApprovals(root: string, target: string, path?: string) {
  const grants = new Map<Scope, number>();
  if (!path) return grants;
  const evidencePath = realpathSync(path);
  const local = relative(realpathSync(root), evidencePath);
  if (!local.startsWith('..' + sep) && local !== '..')
    throw new Error(
      'Skill size approval evidence must come from outside the candidate checkout'
    );
  const expected = requestedApprovals(root, target);
  const actual: unknown = JSON.parse(readFileSync(evidencePath, 'utf8'));
  const receivedGrants = object(actual) ? actual.grants : undefined;
  if (
    !object(actual) ||
    actual.version !== expected.version ||
    actual.target !== expected.target ||
    actual.tree !== expected.tree ||
    !Array.isArray(receivedGrants) ||
    receivedGrants.length !== expected.grants.length ||
    !expected.grants.every((grant, index) => {
      const received: unknown = receivedGrants[index];
      return (
        object(received) &&
        Object.entries(grant).every(([key, value]) => received[key] === value)
      );
    })
  )
    throw new Error(
      `Skill size approval evidence does not bind target ${target} and tree ${expected.tree}`
    );
  for (const { scope, bytes } of expected.grants) grants.set(scope, bytes);
  return grants;
}
