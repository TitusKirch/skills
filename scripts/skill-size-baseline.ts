import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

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

function verifyTarget(root: string, revision: string, branch: string) {
  const ref = `refs/heads/${branch}`;
  git(root, 'check-ref-format', ref);
  const tip = git(root, 'ls-remote', '--exit-code', 'origin', ref).split(
    '\t'
  )[0];
  if (!isSha(tip)) throw new Error('invalid pull request target tip');
  // The target may have advanced since checkout.
  if (
    spawnSync('git', ['cat-file', '-e', `${tip}^{commit}`], { cwd: root })
      .status !== 0
  )
    git(
      root,
      'fetch',
      '--no-tags',
      '--no-write-fetch-head',
      '--refmap=',
      'origin',
      ref
    );
  if (!contains(root, revision, tip))
    throw new Error(`target parent is not in the history of origin/${branch}`);
}

interface Baseline {
  ledger: Sizes;
  total: number;
  revision: string;
}

export function sizeBaseline(root: string, env: Env): Baseline {
  const target = env.SKILL_SIZE_TARGET ?? 'dev';
  let expected = `refs/remotes/origin/${target}`;
  try {
    let candidate = 'HEAD';
    let pullRequest:
      | { head: string; branch: string; trunk?: { ref: string; sha: string } }
      | undefined;
    if (env.GITHUB_ACTIONS === 'true') {
      expected = `GitHub ${env.GITHUB_EVENT_NAME ?? 'event'} baseline`;
      if (!env.GITHUB_EVENT_PATH) throw new Error('missing event payload');
      const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
      if (env.GITHUB_EVENT_NAME === 'pull_request') {
        const pr = event.pull_request;
        const base = pr?.base?.sha;
        const trunk = pr?.stack?.base;
        const targetBranch = pr?.stack == null ? pr?.base?.ref : trunk?.ref;
        if (
          !isSha(base) ||
          !isSha(pr?.head?.sha) ||
          typeof pr.base.ref !== 'string' ||
          !['dev', 'main'].includes(targetBranch) ||
          (pr.stack != null && !isSha(trunk?.sha))
        )
          throw new Error('invalid pull request base or head');
        expected = `pull request target origin/${pr.base.ref}`;
        pullRequest = {
          head: pr.head.sha,
          branch: pr.base.ref,
          trunk: trunk && trunk.ref !== pr.base.ref ? trunk : undefined
        };
      } else if (
        env.GITHUB_EVENT_NAME === 'push' &&
        event.ref === 'refs/heads/dev'
      ) {
        expected = typeof event.before === 'string' ? event.before : expected;
        if (!isSha(event.before) || event.after !== env.GITHUB_SHA)
          throw new Error('invalid dev push endpoints');
      } else if (env.GITHUB_EVENT_NAME === 'merge_group') {
        const group = event.merge_group;
        if (
          event.action !== 'checks_requested' ||
          group?.base_ref !== 'refs/heads/dev' ||
          !isSha(group.base_sha) ||
          !isSha(group.head_sha) ||
          group.base_sha === group.head_sha ||
          group.head_sha !== env.GITHUB_SHA ||
          typeof group.head_ref !== 'string' ||
          !group.head_ref.startsWith('refs/heads/gh-readonly-queue/dev/') ||
          group.head_ref !== env.GITHUB_REF
        )
          throw new Error('invalid dev merge group endpoints');
        expected = group.base_sha;
      } else {
        throw new Error('unsupported GitHub event');
      }
      if (
        !isSha(env.GITHUB_SHA) ||
        git(root, 'rev-parse', 'HEAD') !== env.GITHUB_SHA
      )
        throw new Error('checkout does not match the GitHub candidate SHA');
      candidate = env.GITHUB_SHA;
      if (git(root, 'status', '--porcelain'))
        throw new Error('GitHub candidate checkout has local changes');
    } else if (target !== 'dev' && target !== 'main') {
      throw new Error('SKILL_SIZE_TARGET must be dev or main');
    }

    if (pullRequest) {
      const [targetParent, headParent, ...otherParents] = git(
        root,
        'show',
        '-s',
        '--format=%P',
        candidate
      ).split(' ');
      if (
        !isSha(targetParent) ||
        headParent !== pullRequest.head ||
        otherParents.length
      )
        throw new Error('pull request merge candidate has different parents');
      expected = targetParent;
      verifyTarget(root, targetParent, pullRequest.branch);
      if (pullRequest.trunk) {
        verifyTarget(root, pullRequest.trunk.sha, pullRequest.trunk.ref);
        // A lower layer can edit the ledger. Only the trunk can authorize a budget.
        const shared = git(
          root,
          'merge-base',
          '--all',
          pullRequest.trunk.sha,
          targetParent
        );
        if (!isSha(shared)) throw new Error('ambiguous stack trunk baseline');
        expected = shared;
      }
    }

    const revision = git(root, 'rev-parse', '--verify', `${expected}^{commit}`);
    if (!pullRequest && !contains(root, revision, candidate)) {
      throw new Error('candidate does not contain the integration base');
    }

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
      ceilings.some(
        ([path, { skillMd }]) => ledger.aboveLimit[path] !== skillMd
      )
    )
      throw new Error('inconsistent aboveLimit entries');
    return { ledger, total, revision };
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

// The trusted target binds the grant to one baseline and tree. The issue
// comment independently supplies the owner's approval for that grant.
export function sizeApprovals(
  root: string,
  revision: string,
  readComment: ReadApprovalComment = readGitHubComment
): Map<string, number> {
  const format = '%P%n%T%n%(trailers:key=Skill-Size-Approval,valueonly)';
  const [parent, baselineTree, ...trailers] = git(
    root,
    'show',
    '-s',
    `--format=${format}`,
    revision
  ).split('\n');
  const grants = new Map<string, number>();
  if (
    !trailers.length ||
    !isSha(parent) ||
    baselineTree !== git(root, 'rev-parse', `${parent}^{tree}`)
  )
    return grants;
  if (git(root, 'status', '--porcelain')) return grants;

  const tree = git(root, 'rev-parse', 'HEAD^{tree}');
  for (const trailer of trailers) {
    const match =
      /^(#(?<issue>[1-9]\d*) (?<base>[a-f0-9]{40}) (?<tree>[a-f0-9]{40}) (?<scope>total|aboveLimit\/[a-z0-9-]+\/[a-z0-9-]+) \+(?<bytes>[1-9]\d*)) (?<comment>[1-9]\d*)$/.exec(
        trailer
      );
    if (!match || !match.groups) return new Map();
    const {
      issue,
      base,
      tree: approvedTree,
      scope,
      bytes,
      comment
    } = match.groups;
    const increase = Number(bytes);
    if (
      base !== parent ||
      approvedTree !== tree ||
      !size(increase) ||
      grants.has(scope!) ||
      !isOwnerApproval(readComment, issue!, comment!, match[1]!)
    )
      return new Map();
    grants.set(scope!, increase);
  }
  return grants;
}
