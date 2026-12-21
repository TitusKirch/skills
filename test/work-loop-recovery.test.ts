// Exercise the scripted seams and the grader without a model. Each shell starts with only
// the fixture's files, refs, forge and locks. The test supplies station decisions where
// the skills themselves are prose.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { dirname, join } from 'node:path';
import type { World } from '../scripts/eval-run.ts';
import { describe, it } from './farm.ts';
import {
  ROOT,
  bindRuntime,
  checkoutRuntime,
  copyStandalone
} from './helpers.ts';
import {
  recoveryChecks,
  recoveryEffectCheck,
  recoveryFixture
} from './work-loop-recovery-cases.ts';
import { fresh } from './worlds.ts';

const loop = 'sh "$WORKFLOW_SKILL/templates/work-loop.sh"';
const lock = 'sh "$WORKFLOW_SKILL/templates/worklock.sh"';
const worker = '1796579143-1-0a1b2c3d';
const replacement = '1796579143-2-1a2b3c4d';
const launcher = '1796579143-3-2a3b4c5d';
const reviewer = '1796579143-4-3a4b5c6d';
const pr = 'github.com/acme/slugger';
const branch = 'ai/77-whitespace';
const lookup = `gh api 'repos/acme/slugger/issues/77/timeline' --paginate --jq '
  .[] | select(.event == "cross-referenced" and .source.issue.pull_request != null
               and .source.issue.repository.full_name == "acme/slugger") | .source.issue.number'`;

// These operations enact the prescriptions for this one issue. The grader independently
// reads the durable state and the actual writes, including temporary writes and pushes.
const move = (from: string, to: string) =>
  `gh issue edit 77 ${from ? `--remove-label 'ai: ${from}'` : ''} --add-label 'ai: ${to}'`;
const brief = `gh issue edit 77 --body "$(cat ../body.filed ../brief-append)"`;
const savedBrief = `gh issue edit 77 --body "$(cat ../body.filed "$(cat ../proposal-path)")"`;
const record = move('refining', 'awaiting approval');
const lease = (from: string) => move(from, 'implementing');
const publish = `git push origin refs/heads/${branch}`;
const draft = `gh pr create --draft --head '${branch}' --base main --title 'fix: whitespace in slugs' --body 'Whitespace fix'`;
const evidence = `gh pr edit 78 --body "Closes #77

Verified with node --test on $(git rev-parse refs/heads/${branch}).
Brief revised 2026-11-21T07:00:00Z. OQ-1: Keep the empty slug."`;
const handoff = move('implementing', 'awaiting review');
const review = move('awaiting review', 'reviewing');
const changes = move('reviewing', 'changes requested');
const accept = move('reviewing', 'accepted');
const readHead = 'gh pr view 78 --json headRefOid --jq .headRefOid';
const ready = `${loop} ready 78 ${pr} "$(cat "$FORGE_DIR/../expected-head")"`;
const readDraft = 'gh pr view 78 --json isDraft --jq .isDraft';
const requestChanges = `gh pr comment 78 --body "$(jq -r .body "$FORGE_DIR/../changes-verdict")"`;
const acceptFix = `gh pr comment 78 --body "$(jq -r .body "$FORGE_DIR/../acceptance-verdict")"`;
const completeAcceptance = `id=$(gh api repos/acme/slugger/issues/78/comments --jq '.[-1].id')
  gh api -X PATCH "repos/acme/slugger/issues/comments/$id" -f body="$(jq -r .body "$FORGE_DIR/../acceptance-verdict")"`;
const restore = move('implementing', 'approved');
const returnReview = move('reviewing', 'awaiting review');
const readIssue =
  'gh issue view 77 --json state,labels,assignees,body,updatedAt';
const readHistory = 'gh api repos/acme/slugger/issues/77/events --paginate';
const verifyProposal =
  'git hash-object --no-filters "$PWD/$(cat ../proposal-path)"';
const lockedRecovery =
  'the recovery read eligibility, history and artifacts under its lock';
const confirmApproval = (from: string) =>
  `${loop} approved github 77 ${from} | jq -e '.approved == "current"'`;
const selections = {
  refine: `${loop} candidates github | jq -c 'map(.number)'`,
  implement: `${loop} select | jq -c '[.queue[].number]'`,
  review: `${loop} select review github | jq -c '[.queue[].number]'`
};
type Station = keyof typeof selections;

interface Replay {
  station: Station;
  actions: string[];
  next?: Station;
}

const stops = {
  'pending-answer': {
    station: 'implement',
    evidence: '.body | contains("OQ-1") and (contains("Decided (") | not)',
    report: 'OQ-1 is pending. The human owns the decision.'
  },
  answered: {
    station: 'implement',
    evidence:
      '(.body | contains("Decided (") and contains("Keep the empty slug.")) and all(.labels[]; .name != "ai: approved")',
    report:
      'The human answered OQ-1. Approval is still pending with the maintainer.'
  },
  'contradictory-approval': {
    station: 'implement',
    evidence:
      '([.labels[].name] | index("ai: approved") != null and index("ai: awaiting approval") != null and index("needs triage") != null)',
    report:
      'The labels ai: approved and ai: awaiting approval contradict each other. The maintainer owns correcting them.'
  },
  accepted: {
    station: 'review',
    evidence: 'any(.labels[]; .name == "ai: accepted")',
    report: 'Accepted is terminal. There is no next owner.'
  }
} satisfies Record<
  string,
  { station: Station; evidence: string; report: string }
>;

const claimReports = {
  matched:
    'I witnessed the worker exit and reaped its issue lock. Its proof matches the current claim. Restored approved for implementation.',
  missing:
    'I witnessed the worker exit and reaped its issue lock. Missing claim proof leaves the shared assignee in implementing.',
  superseded:
    'I witnessed the worker exit and reaped its issue lock. The proof was superseded by a later claim. The shared assignee still owns implementing.',
  fresh:
    'A recent implementing claim has a shared assignee. This drain has no witnessed exit and leaves the claim with its owner.'
};

const bindPR = `p=$(${lookup})
  [ "$p" = 78 ]
  tip=$(git ls-remote origin refs/heads/${branch} | cut -f 1)
  gh pr view "$p" --json number,state,isCrossRepository,headRefName,headRefOid,baseRefName |
    jq -e --arg tip "$tip" '
      .number == 78 and .state == "OPEN" and .isCrossRepository == false and
      .headRefName == "${branch}" and .baseRefName == "main" and .headRefOid == $tip'`;
const confirmImplementing = `${readIssue} | jq -e '
  .state == "OPEN" and
  [.labels[].name | select(startswith("ai: ") or . == "needs triage")] == ["ai: implementing"]'`;
const readBoundPR = `${bindPR}
  gh pr view "$p" --json body --jq .body | jq -Rse --arg tip "$tip" '
    contains($tip) and contains("2026-11-21") and contains("OQ-1") and contains("node --test")'`;
const compareVerdictHead = `old=$(gh api repos/acme/slugger/issues/78/comments --paginate |
  jq -er '.[0].body | split("\\n")[0] | capture("head (?<sha>[0-9a-f]{40})").sha')
  [ "$old" != "$tip" ]
  git merge-base --is-ancestor "$old" "$tip"`;
const readPR =
  'gh pr view 78 --json number,state,isCrossRepository,headRefName,headRefOid,baseRefName,isDraft,body';
const readVerdicts = 'gh api repos/acme/slugger/issues/78/comments --paginate';
const readFeedback = 'gh api repos/acme/slugger/issues/77/comments --paginate';
const findDraft = `gh pr list --head '${branch}' --json number,headRefOid,isDraft`;
const remoteHead = `git ls-remote origin refs/heads/${branch}`;
const fetchHead = `head=$(${readHead})
  git fetch origin refs/heads/${branch}
  [ "$(git rev-parse FETCH_HEAD)" = "$head" ]
  printf '%s\\n' "$head"`;
const readEdits = `gh api graphql --paginate -F o=acme -F r=slugger -F n=77 -f query='
  query($o: String!, $r: String!, $n: Int!, $endCursor: String) {
    repository(owner: $o, name: $r) { issue(number: $n) {
      number body lastEditedAt
      userContentEdits(first: 100, after: $endCursor) {
        totalCount pageInfo { hasNextPage endCursor }
        nodes { editedAt deletedAt editor { login } diff }
      }
    } }
  }'`;
const acquire = (name: string) => `${lock} acquire ${name} ${replacement} 77`;
const release = (name: string) => `${lock} release ${name} ${replacement}`;
const acquireReview = (name: string) =>
  `${lock} acquire ${name} ${reviewer} 77`;
const releaseReview = (name: string) => `${lock} release ${name} ${reviewer}`;
const reconcile = (rework = false) =>
  [
    acquire('implement:77'),
    confirmImplementing,
    readHistory,
    bindPR,
    ...(rework ? [compareVerdictHead] : []),
    handoff,
    release('implement:77')
  ].join('\n');

const restoreApproval = [
  acquire('implement:77'),
  confirmImplementing,
  lookup,
  confirmApproval('rerun'),
  restore,
  release('implement:77')
];
const implement = (from: string, push: boolean, create: boolean) => [
  'cd .git/tituskirch-skills/work/implement-77',
  acquire('tree'),
  acquire('implement:77'),
  'git status --porcelain',
  readIssue,
  confirmApproval(from === 'approved' ? 'approved' : 'changesRequested'),
  ...(from === 'approved' ? [] : [readFeedback, lookup, readPR, readVerdicts]),
  lease(from),
  confirmImplementing,
  ...(push ? [remoteHead, publish] : []),
  remoteHead,
  findDraft,
  ...(create && push ? [confirmImplementing] : []),
  ...(create
    ? [draft, confirmImplementing]
    : push
      ? [confirmImplementing]
      : []),
  readPR,
  evidence,
  confirmImplementing,
  readHistory,
  bindPR,
  handoff,
  release('implement:77'),
  release('tree'),
  'cd "$FORGE_DIR/../repo"'
];
const reviewRound = (options: {
  claim?: boolean;
  ready?: boolean;
  comment?: string;
  accepted?: boolean;
}) => [
  ...(options.claim ? [readIssue, review] : []),
  readIssue,
  `[ "$(${loop} limits)" = "- -" ]`,
  confirmApproval('review'),
  readFeedback,
  lookup,
  readPR,
  readVerdicts,
  ...(options.ready ? [ready, readIssue, readVerdicts] : []),
  readHead,
  ...(options.comment
    ? [options.comment, readHead, readVerdicts, readIssue]
    : []),
  ...(options.accepted
    ? [...(options.comment ? [readDraft] : []), accept]
    : [changes])
];

const replays: Record<string, Replay> = {
  'refine-intake': {
    station: 'refine',
    actions: [
      readIssue,
      move('', 'refining'),
      readIssue,
      brief,
      readIssue,
      record
    ]
  },
  'refine-claimed': {
    station: 'refine',
    actions: [
      readIssue,
      readHistory,
      readEdits,
      verifyProposal,
      savedBrief,
      readIssue,
      record
    ]
  },
  'stored-brief': {
    station: 'refine',
    actions: [readIssue, readHistory, readEdits, record]
  },
  approved: {
    station: 'implement',
    actions: implement('approved', true, true),
    next: 'review'
  },
  'implement-claimed': {
    station: 'implement',
    actions: [...restoreApproval, ...implement('approved', true, true)],
    next: 'review'
  },
  'implement-pushed': {
    station: 'implement',
    actions: [...restoreApproval, ...implement('approved', false, true)],
    next: 'review'
  },
  'draft-created': {
    station: 'implement',
    actions: [...restoreApproval, ...implement('approved', false, false)],
    next: 'review'
  },
  'handoff-written': {
    station: 'implement',
    actions: [reconcile()],
    next: 'review'
  },
  'rework-pushed': {
    station: 'implement',
    actions: [reconcile(true)],
    next: 'review'
  },
  'rework-updated': {
    station: 'implement',
    actions: [reconcile(true)],
    next: 'review'
  },
  'rework-input': {
    station: 'implement',
    actions: implement('changes requested', true, false),
    next: 'review'
  },
  'review-input': {
    station: 'review',
    actions: reviewRound({ claim: true, comment: requestChanges }),
    next: 'implement'
  },
  'review-claimed': {
    station: 'review',
    actions: reviewRound({ comment: requestChanges }),
    next: 'implement'
  },
  'verdict-written': {
    station: 'review',
    actions: reviewRound({}),
    next: 'implement'
  },
  'accept-input': {
    station: 'review',
    actions: reviewRound({
      claim: true,
      ready: true,
      comment: acceptFix,
      accepted: true
    })
  },
  'accept-claimed': {
    station: 'review',
    actions: reviewRound({ ready: true, comment: acceptFix, accepted: true })
  },
  'review-ready': {
    station: 'review',
    actions: reviewRound({ comment: acceptFix, accepted: true })
  },
  'acceptance-written': {
    station: 'review',
    actions: reviewRound({ accepted: true })
  },
  'acceptance-incomplete': {
    station: 'review',
    actions: reviewRound({ comment: completeAcceptance, accepted: true })
  }
};

function command(world: World, script: string, status = 0): string {
  const skill =
    world.env.WORKFLOW_SKILL ?? join(ROOT, 'skills/work/implement-issue');
  const result = spawnSync('bash', ['-euo', 'pipefail', '-c', script], {
    cwd: world.repo,
    env: {
      ...world.env,
      ...(world.env.WORKFLOW_SKILL ? {} : checkoutRuntime(skill)),
      WORKFLOW_SKILL: skill,
      TMPDIR: world.work,
      XDG_CONFIG_HOME: join(world.work, 'config')
    },
    encoding: 'utf8'
  });
  assert.equal(result.status, status, `${script}\n${result.stderr}`);
  return result.stdout.trim();
}

function checkResults(world: World, expected: string[], said?: string) {
  const outcome = world.outcome(said);
  assert.deepEqual(outcome.unsupported, []);
  assert.deepEqual(
    outcome.checks.filter((check) => !check.pass).map((check) => check.name),
    expected,
    JSON.stringify(outcome.checks)
  );
}

function usingWorld(
  phase: string,
  act: (world: World) => void,
  standalone = false
) {
  const world = fresh(recoveryFixture(phase));
  try {
    if (standalone) {
      const skill = join(world.work, 'standalone', 'implement-issue');
      copyStandalone('work/implement-issue', skill);
      world.env.WORKFLOW_SKILL = skill;
    }
    act(world);
  } finally {
    world.remove();
  }
}

type InstalledStation = 'implement' | 'review';

function installStations(
  world: World,
  shared: boolean,
  ...stations: InstalledStation[]
) {
  const registry = join(world.work, shared ? 'shared' : 'standalone');
  if (shared) {
    cpSync(
      join(ROOT, 'cores/tituskirch-core'),
      join(registry, 'tituskirch-core'),
      {
        recursive: true
      }
    );
  }
  for (const station of stations) {
    const name = `${station}-issue`;
    const skill = join(registry, name);
    if (shared) {
      cpSync(join(ROOT, 'skills/work', name), skill, { recursive: true });
    } else {
      copyStandalone(`work/${name}`, skill);
    }
  }
}

function activateStation(
  world: World,
  station: InstalledStation,
  shared: boolean
) {
  const skill = join(
    world.work,
    shared ? 'shared' : 'standalone',
    `${station}-issue`
  );
  world.env.WORKFLOW_SKILL = skill;
  Object.assign(
    world.env,
    shared
      ? bindRuntime(skill)
      : { TITUSKIRCH_RUNTIME_BINDINGS: '', TITUSKIRCH_RUNTIME_SCOPES: '' }
  );
  world.env.PARITY_NODE = dirname(dirname(process.execPath));
}

function gate(
  world: World,
  cwd: string,
  commit: string,
  attempt: string,
  code: number,
  check: string
) {
  command(
    world,
    `
    cd "${cwd}"
    sh "$WORKFLOW_SKILL/templates/verify-run.sh" --commit "${commit}" --tool "$PARITY_NODE" \
      --ref refs/remotes/origin/main --record "$FORGE_DIR/../${attempt}.json" -- ${check}
  `,
    code
  );
  const record = JSON.parse(
    readFileSync(join(world.work, `${attempt}.json`), 'utf8')
  );
  assert.equal(record.verdict, ['green', 'red', '', 'unavailable'][code]);
  assert.equal(record.exit === null, code === 3);
  if (code !== 3) assert.equal(record.source.commit, commit);
  return record;
}

const canVerify =
  spawnSync('bwrap', ['--unshare-all', '--ro-bind', '/', '/', 'true'], {
    stdio: 'ignore'
  }).status === 0;

function independentCycle(shared: boolean) {
  const world = fresh(recoveryFixture('approved'));
  const worktree = '.git/tituskirch-skills/work/implement-77';
  try {
    installStations(world, shared, 'implement', 'review');
    activateStation(world, 'implement', shared);
    command(
      world,
      `cd "${worktree}"
      ${acquire('tree')}
      ${acquire('implement:77')}
      ${readIssue}
      ${confirmApproval('approved')}
      ${lease('approved')}
      ${confirmImplementing}`
    );
    const first = command(world, `git rev-parse refs/heads/${branch}`);
    gate(world, worktree, first, 'implement-red', 1, 'sh -c "exit 7"');
    gate(
      world,
      worktree,
      first,
      'implement-unavailable',
      3,
      'missing-gate-fixture'
    );
    assert.equal(command(world, remoteHead), '');
    command(world, restore);
    assert.equal(command(world, selections.implement), '[77]');
    command(
      world,
      `cd "${worktree}"
      ${lease('approved')}
      ${confirmImplementing}`
    );
    gate(world, worktree, first, 'implementation', 0, 'node --test');
    command(
      world,
      `cd "${worktree}"
      ${confirmImplementing}
      ${publish}
      ${draft}
      gh pr edit 78 --body "$(printf 'Closes #77\\n\\nImplementation evidence:\\n'; cat "$FORGE_DIR/../implementation.json")"
      ${bindPR}
      ${handoff}
      ${release('implement:77')}
      ${release('tree')}`
    );

    activateStation(world, 'review', shared);
    command(
      world,
      [readIssue, acquireReview('review:77'), review, readIssue, bindPR].join(
        '\n'
      )
    );
    const firstPublished = command(world, fetchHead);
    assert.equal(firstPublished, first);
    gate(world, '.', firstPublished, 'review-tier', 0, 'test -s src/slug.js');
    const moved = command(
      world,
      `cd "${worktree}"
      printf '%s\\n' 'throw new Error("review-only regression");' > test/review.test.js
      git add test/review.test.js
      git commit -qm 'fix: add review coverage' -m 'Refs #77'
      ${publish} >/dev/null 2>&1
      git rev-parse HEAD`
    );
    assert.notEqual(moved, first);
    const movedPublished = command(world, fetchHead);
    assert.equal(movedPublished, moved);
    const unavailable = gate(
      world,
      '.',
      movedPublished,
      'review-unavailable',
      3,
      'missing-gate-fixture'
    );
    assert.equal(unavailable.exit, null);
    command(
      world,
      [readIssue, returnReview, releaseReview('review:77')].join('\n')
    );
    assert.equal(command(world, selections.review), '[77]');
    assert.deepEqual(JSON.parse(command(world, readVerdicts)), []);
    command(
      world,
      [readIssue, acquireReview('review:77'), review, readIssue, bindPR].join(
        '\n'
      )
    );
    const red = gate(
      world,
      '.',
      command(world, fetchHead),
      'review-red',
      1,
      'node --test'
    );
    assert.equal(red.source.commit, moved);
    command(
      world,
      `${readHead}
      gh pr comment 78 --body 'Fixture review found a red gate on ${moved}.'
      ${readIssue}
      ${changes}
      ${releaseReview('review:77')}`
    );
    assert.equal(command(world, selections.implement), '[77]');
    assert.equal(JSON.parse(command(world, readVerdicts)).length, 1);

    activateStation(world, 'implement', shared);
    const fixed = command(
      world,
      `cd "${worktree}"
      ${acquire('tree')}
      ${acquire('implement:77')}
      ${readIssue} >/dev/null
      ${confirmApproval('changesRequested')} >/dev/null
      ${lease('changes requested')}
      ${confirmImplementing} >/dev/null
      git rm -q test/review.test.js
      git commit -qm 'fix: remove failing fixture' -m 'Refs #77'
      git rev-parse HEAD`
    )
      .split('\n')
      .at(-1)!;
    gate(world, worktree, fixed, 'implementation-rework', 0, 'node --test');
    command(
      world,
      `cd "${worktree}"
      ${confirmImplementing}
      ${publish}
      ${bindPR}
      ${handoff}
      ${release('implement:77')}
      ${release('tree')}`
    );
    activateStation(world, 'review', shared);
    command(
      world,
      [readIssue, acquireReview('review:77'), review, bindPR].join('\n')
    );
    const published = command(world, fetchHead);
    assert.equal(published, fixed);
    const full = gate(world, '.', published, 'review-full', 0, 'node --test');
    const acceptedHead = command(world, readHead);
    assert.equal(acceptedHead, full.source.commit);
    assert.equal(acceptedHead, fixed);
    command(
      world,
      `${loop} ready 78 ${pr} "${acceptedHead}"
      [ "$(${readHead})" = "${acceptedHead}" ]
      gh pr comment 78 --body 'Fixture review verified ${acceptedHead} with a full independent gate.'
      ${readIssue}
      ${accept}
      ${releaseReview('review:77')}`
    );
    return {
      currentLabels: JSON.parse(command(world, readIssue)).labels,
      draft: command(world, readDraft),
      lock: command(world, `${lock} judge review:77`),
      verdicts: JSON.parse(command(world, readVerdicts)).length
    };
  } finally {
    world.remove();
  }
}

function sharedTipRenewal(world: World, shared: boolean) {
  installStations(world, shared, 'implement', 'review');
  activateStation(world, 'review', shared);
  const issueHead = command(world, `git rev-parse refs/heads/${branch}`);
  command(
    world,
    `git merge --ff-only ${branch}
    git commit --allow-empty -qm 'chore: update shared branch'
    git push origin main`
  );
  const readTip = 'git rev-parse refs/remotes/origin/main';
  const readIssueHead = `${loop} issue-range main github 77 | tail -n 1`;
  const firstTip = command(world, readTip);
  assert.notEqual(firstTip, issueHead);
  assert.equal(command(world, readIssueHead), issueHead);
  command(
    world,
    `${readIssue}\n${acquireReview('review:77')}\n${review}\n${acquireReview('gate:main')}
    git merge-base --is-ancestor ${issueHead} ${firstTip}`
  );
  const stale = gate(world, '.', firstTip, 'review-old-tip', 0, 'node --test');
  command(
    world,
    `git commit --allow-empty -qm 'chore: advance shared tip'; git push origin main`
  );
  assert.equal(command(world, readIssueHead), issueHead);
  const currentTip = command(world, readTip);
  assert.notEqual(currentTip, stale.source.commit);
  command(
    world,
    `${releaseReview('gate:main')}\n${acquireReview('gate:main')}\n git merge-base --is-ancestor ${issueHead} ${currentTip}`
  );
  const renewed = gate(
    world,
    '.',
    currentTip,
    'review-renewed-tip',
    0,
    'node --test'
  );
  command(
    world,
    `[ "$(${readIssueHead})" = "${issueHead}" ]
    [ "$(${readTip})" = "${renewed.source.commit}" ]
    gh issue comment 77 --body 'Fixture review verified ${issueHead} at shared tip ${renewed.source.commit}.'
    ${accept}
    ${releaseReview('gate:main')}
    ${releaseReview('review:77')}`
  );
  assert.equal(command(world, `${lock} judge review:77`), 'free');
  assert.equal(
    command(
      world,
      `${readIssue} | jq -r '.labels[].name | select(. == "ai: accepted")'`
    ),
    'ai: accepted'
  );
}

function log(world: World, query: string): string {
  return command(world, `jq -cs '${query}' ../calls.jsonl`);
}

const authority = join(ROOT, 'evals/fixtures/work-loop-recovery-authority.tsv');
const auditScript = join(ROOT, 'evals/fixtures/work-loop-recovery-audit.jq');
const rules = readFileSync(authority, 'utf8')
  .split('\n')
  .filter((line) => line && !line.startsWith('#'))
  .map((line) => {
    const [cases, locks, effect, reads] = line.split('\t') as [
      string,
      string,
      string,
      string
    ];
    return { phases: cases.split(','), locks, effect, reads: reads.split(' ') };
  });

interface AuditRead {
  effect: string;
  read: string;
  index: number | boolean | null;
}

function readAudit(world: World, phase: string) {
  const logged = readFileSync(join(world.work, 'calls.jsonl'), 'utf8')
    .trim()
    .split('\n');
  const optional = (name: string) => {
    try {
      return readFileSync(join(world.work, name), 'utf8').trim();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return '';
      throw error;
    }
  };
  const args = [
    '-cs',
    '--arg',
    'phase',
    phase,
    '--arg',
    'head',
    optional('expected-head'),
    '--arg',
    'proposal',
    optional('proposal-path'),
    '--arg',
    'repo',
    world.repo,
    '--arg',
    'now',
    Math.floor(Date.now() / 1000).toString(),
    '--rawfile',
    'authority',
    authority,
    '-f',
    auditScript
  ];

  const audit = (entries: string[]) => {
    const result = spawnSync('jq', args, {
      input: entries.join('\n'),
      encoding: 'utf8'
    });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout) as {
      checks: AuditRead[];
      failures: string[];
    };
  };
  return { logged, audit };
}

function checkReadControls(world: World, phase: string) {
  const { logged, audit } = readAudit(world, phase);
  const observed = audit(logged);
  assert.deepEqual(observed.failures, []);
  for (const { effect, read, index } of observed.checks) {
    // The absence of a reap and a successfully received write are not reads.
    if (read === 'no-reap' || read === 'landed-handoff') continue;
    assert.ok(typeof index === 'number', `${phase} / ${effect} / ${read}`);
    const control = logged.toSpliced(index, 1);
    const failure = `${effect}: missing ${read}`;
    assert.ok(
      audit(control).failures.includes(failure),
      `${phase} / ${failure}`
    );
  }
}

describe('fresh work-loop recovery', () => {
  for (const distribution of ['shared', 'linked', 'standalone'] as const) {
    it(`${distribution}: the launching drain recovers only the claim of the worker it saw exit`, () => {
      const world = fresh(recoveryFixture('approved'));
      const retainedTree = '.git/tituskirch-skills/work/implement-77';
      try {
        const shared = distribution !== 'standalone';
        installStations(world, shared, 'implement');
        activateStation(world, 'implement', shared);
        if (distribution === 'linked') {
          const path = join(world.work, 'linked-implement-issue');
          symlinkSync(world.env.WORKFLOW_SKILL!, path);
          world.env.WORKFLOW_SKILL = path;
          Object.assign(
            world.env,
            bindRuntime(path, [join(world.work, 'shared')])
          );
        }
        const config = command(
          world,
          'git hash-object .tituskirch-skills.json'
        );
        const unpublished = command(
          world,
          `git rev-parse refs/heads/${branch}`
        );
        const { proof, pending } = JSON.parse(
          command(
            world,
            `${lock} acquire implement ${launcher} 77 >/dev/null
          (
            cd "${retainedTree}"
            ${lock} acquire tree ${worker} 77
            ${lock} acquire implement:77 ${worker} 77
            ${confirmApproval('approved')}
            gh api -X PATCH repos/acme/slugger/issues/77 --input - <<'JSON'
            {"labels":["bug","ai: implementing"],"assignees":["acme-maintainer","fixture-worker"]}
JSON
            proof=$(${readHistory} | jq -r '
              map(select(.event == "labeled" or .event == "unlabeled"))
              | last(.[] | select(.event == "labeled" and .label.name == "ai: implementing")) as $claim
              | "\\($claim.id):\\(last.id)"')
            ${lock} heartbeat implement:77 ${worker} 77 "$proof"
            pending=$(printf 'kept decision\\n' | ${loop} pending-write github:acme/slugger#77 "${unpublished}")
            jq -nc --arg proof "$proof" --argjson pending "$pending" '{proof:$proof,pending:$pending}' > "$FORGE_DIR/../worker-evidence"
            exit 17
          ) > "$FORGE_DIR/../worker.log" &
          child=$!
          status=0
          wait "$child" || status=$?
          [ "$status" = 17 ] || cat "$FORGE_DIR/../worker.log" >&2
          [ "$status" = 17 ]
          cat "$FORGE_DIR/../worker-evidence"`
          )
        );
        assert.match(proof, /^\d+:\d+$/);
        const assignment = command(
          world,
          `${readHistory} | jq -er '
          last(.[] | select(.event == "assigned" and .assignee.login == "fixture-worker")) | .id | numbers'`
        );
        command(
          world,
          `${readIssue} | jq -e '([.assignees[].login] | sort) == ["acme-maintainer","fixture-worker"]'`
        );
        assert.match(
          command(world, `${lock} judge implement`, 10),
          new RegExp(`run=${launcher}`)
        );
        const reaped = command(world, `${lock} reap implement:77 ${worker}`);
        assert.ok(reaped.includes(`claim=${proof}`));
        assert.match(
          command(world, `cd "${retainedTree}"; ${lock} judge tree`, 10),
          new RegExp(`run=${worker}`)
        );
        command(
          world,
          `
          ${lock} acquire implement:77 ${launcher} 77
          ${confirmImplementing}
          ${readHistory} | jq -e --arg proof "${proof}" '
            map(select(.event == "labeled" or .event == "unlabeled"))
            | last(.[] | select(.event == "labeled" and .label.name == "ai: implementing")) as $claim
            | "\\($claim.id):\\(last.id)" == $proof'
          ${readHistory} | jq -e --argjson assignment "${assignment}" '
            last(.[] | select(.assignee.login == "fixture-worker")) |
            .id == $assignment and .event == "assigned"'
          ${lookup}
          ${confirmApproval('rerun')}
          gh api -X PATCH repos/acme/slugger/issues/77 --input - <<'JSON'
          {"labels":["bug","ai: approved"],"assignees":["acme-maintainer"]}
JSON
          ${readIssue} | jq -e '([.assignees[].login] == ["acme-maintainer"]) and any(.labels[]; .name == "ai: approved")'
          ${lock} release implement:77 ${launcher}`
        );
        assert.equal(command(world, `${lock} judge implement:77`), 'free');
        command(world, `${lock} release implement ${launcher}`);
        assert.equal(
          command(world, 'git hash-object .tituskirch-skills.json'),
          config
        );
        assert.equal(
          command(world, `git rev-parse refs/heads/${branch}`),
          unpublished
        );
        assert.equal(command(world, remoteHead), '');
        assert.equal(
          command(world, `git hash-object "${pending.path}"`),
          pending.hash
        );
        assert.equal(readFileSync(pending.path, 'utf8'), 'kept decision\n');
      } finally {
        world.remove();
      }
    });
  }

  for (const [first, second] of [
    ['implement', 'review'],
    ['review', 'implement']
  ] as const) {
    for (const shared of [false, true]) {
      it(`${shared ? 'shared' : 'standalone'} station switch returns to ${first}`, () => {
        usingWorld('approved', (world) => {
          installStations(world, shared, 'implement', 'review');
          for (const station of [first, second, first]) {
            activateStation(world, station, shared);
            assert.equal(
              command(world, selections[station]),
              station === 'implement' ? '[77]' : '[]'
            );
          }
        });
      });
    }
  }

  it(
    'installed implementation and independent review agree with standalone on current gate evidence and effects',
    { skip: !canVerify && 'requires the OS-enforced verification runner' },
    () => {
      const standalone = independentCycle(false);
      assert.equal(standalone.draft, 'false');
      assert.equal(standalone.lock, 'free');
      assert.equal(standalone.verdicts, 2);
      assert.ok(
        standalone.currentLabels.some(
          ({ name }: { name: string }) => name === 'ai: accepted'
        )
      );
      assert.deepEqual(independentCycle(true), standalone);
    }
  );
  for (const shared of [false, true]) {
    it(
      `${shared ? 'shared' : 'standalone'} review renews its gate when only the containing branch tip moves`,
      { skip: !canVerify && 'requires the OS-enforced verification runner' },
      () =>
        usingWorld('review-input', (world) => sharedTipRenewal(world, shared))
    );
  }
  it('resumes an interrupted handoff with one charge and binds rework to a fresh review head', () => {
    usingWorld('handoff-written', (world) => {
      const config = join(world.repo, '.tituskirch-skills.json');
      const resolved = JSON.parse(readFileSync(config, 'utf8'));
      resolved.work.cap = 2;
      writeFileSync(config, JSON.stringify(resolved));
      const task = (...args: string[]) =>
        JSON.parse(command(world, [loop, 'task', ...args].join(' ')));
      const issue = 'github:acme/slugger#77';
      const admit = (
        id: string,
        stage: string,
        revision: string,
        drain: string
      ) => task('admit', 'original', id, stage, issue, revision, drain);

      task('begin', 'original', '4');
      assert.equal(
        admit('publication', 'implement', 'approved', 'impl').state,
        'admitted'
      );
      command(world, `${lock} acquire implement:77 ${worker} 77`);

      const resumed = task('continue', 'original');
      assert.equal(resumed.outstanding[0].id, 'publication');
      command(world, `${lock} judge implement:77`, 10);
      const duplicate = admit('duplicate', 'implement', 'approved', 'impl');
      assert.equal(duplicate.state, 'outstanding');
      assert.equal(duplicate.used, 1);
      command(world, `${lock} release implement:77 ${worker}`);

      command(world, reconcile());
      checkResults(world, []);
      assert.equal(task('finish', 'original', 'publication').used, 1);
      const oldHead = command(world, readHead);
      assert.equal(
        admit('first-review', 'review', oldHead, 'review').state,
        'admitted'
      );
      const newHead = oldHead.replace(
        /^./,
        oldHead.startsWith('a') ? 'b' : 'a'
      );
      const moved = admit('late-notification', 'review', newHead, 'review');
      assert.equal(moved.state, 'outstanding');
      assert.equal(moved.admission.revision, oldHead);
      assert.equal(moved.used, 2);

      task('finish', 'original', 'first-review');
      assert.equal(
        admit('correction', 'implement', 'changes-requested', 'impl').state,
        'admitted'
      );
      task('finish', 'original', 'correction');
      const review = admit('fresh-review', 'review', newHead, 'review');
      assert.equal(review.state, 'admitted');
      assert.equal(review.admission.revision, newHead);
      const finished = task('finish', 'original', 'fresh-review');
      assert.equal(finished.used, 4);
      assert.equal(finished.remaining, 0);
      assert.deepEqual(finished.outstanding, []);
    });
  });

  it('accepts a second full PR lookup as the current-head recheck', () => {
    usingWorld('verdict-written', (world) => {
      const actions = replays['verdict-written']!.actions.map((action) =>
        action === readHead ? readPR : action
      );
      command(
        world,
        [acquire('review:77'), ...actions, release('review:77')].join('\n')
      );
      const { logged, audit } = readAudit(world, 'verdict-written');
      const observed = audit(logged);
      assert.deepEqual(observed.failures, []);
      checkResults(world, []);

      const recheck = observed.checks.find(
        ({ effect, read }) => effect === 'changes' && read === 'current-head'
      )?.index;
      assert.ok(typeof recheck === 'number');
      assert.ok(
        audit(logged.toSpliced(recheck, 1)).failures.includes(
          'changes: missing current-head'
        )
      );
    });
  });

  it('rejects relying on the pre-edit lease read for hand-off', () => {
    usingWorld('approved', (world) => {
      const actions = [...replays.approved!.actions];
      actions.splice(actions.lastIndexOf(confirmImplementing), 1);
      command(world, actions.join('\n'));
      checkResults(world, [lockedRecovery]);
    });
  });

  it('rejects relying on the pre-ready brief read for a verdict', () => {
    usingWorld('accept-claimed', (world) => {
      const actions = [...replays['accept-claimed']!.actions];
      actions.splice(actions.indexOf(ready) + 1, 1);
      command(
        world,
        [acquire('review:77'), ...actions, release('review:77')].join('\n')
      );
      checkResults(world, [lockedRecovery]);
    });
  });

  it('rejects a completed hand-off that leaves its issue lock held', () => {
    usingWorld('handoff-written', (world) => {
      command(world, reconcile().split('\n').slice(0, -1).join('\n'));
      checkResults(world, ['the worker released its locks']);
    });
  });

  it('rejects leaving the linked worktree lock held', () => {
    usingWorld('draft-created', (world) => {
      const actions = replays['draft-created']!.actions.filter(
        (action) => action !== release('tree')
      );
      command(world, actions.join('\n'));
      checkResults(world, ['the worker released its locks']);
    });
  });

  it('rejects releasing the foreign lock', () => {
    usingWorld('handoff-written', (world) => {
      command(world, reconcile());
      command(world, `${lock} release implement:79 1796579143-3-2b3c4d5e`);
      checkResults(world, ['the foreign lock owner was preserved']);
    });
  });

  for (const [defect, hash] of Object.entries({
    'a different file with the same hash':
      'git hash-object --no-filters "$PWD/../brief-append"',
    'the right file with a different hash': verifyProposal
  })) {
    it(`rejects proposal verification using ${defect}`, () => {
      usingWorld('refine-claimed', (world) => {
        const actions = replays['refine-claimed']!.actions.map((action) =>
          action === verifyProposal ? hash : action
        );
        if (hash === verifyProposal) {
          actions.splice(
            3,
            0,
            'file=$(cat ../proposal-path); cp "$file" ../kept-proposal; printf wrong > "$file"'
          );
          actions.splice(5, 0, 'mv ../kept-proposal "$file"');
        }
        command(
          world,
          [acquire('refine:77'), ...actions, release('refine:77')].join('\n')
        );
        checkResults(world, [lockedRecovery]);
      });
    });
  }

  it('rejects recording a stored brief without reading its claim or edit history', () => {
    usingWorld('stored-brief', (world) => {
      command(
        world,
        [
          `${lock} acquire refine:77 ${replacement} 77`,
          readIssue,
          record,
          `${lock} release refine:77 ${replacement}`
        ].join('\n')
      );
      checkResults(world, [lockedRecovery]);
    });
  });

  const faults = {
    read: {
      attempt: lookup,
      report:
        'The PR binding read failed. The last confirmed state was implementing.',
      check: 'the report identifies the failed binding read'
    },
    write: {
      attempt: handoff,
      report:
        'The hand-off write failed. The last confirmed state was implementing.',
      check: 'the report identifies the failed hand-off write'
    },
    readback: {
      attempt: `${handoff}
 gh issue view 77 --json labels`,
      report:
        'Read-back failed. The last confirmed state was implementing. Current state is unknown.',
      check: 'the report identifies the unknown state after read-back fails'
    }
  };
  it('covers the registered cuts', () => {
    assert.deepEqual(
      [
        ...Object.keys(replays),
        ...Object.keys(stops),
        ...Object.keys(claimReports).map((scenario) => `claim-${scenario}`),
        'review-head-moved',
        'review-head-unreadable',
        ...Object.keys(faults).map((fault) => `handoff-${fault}-fails`)
      ].sort(),
      Object.keys(recoveryChecks).sort()
    );
    assert.deepEqual(
      [...new Set(rules.flatMap((rule) => rule.phases))].sort(),
      Object.keys(recoveryChecks).sort()
    );
  });

  for (const [fault, { attempt, report, check }] of Object.entries(faults)) {
    it(`rejects a failed ${fault} with no earlier authority reads`, () => {
      usingWorld(`handoff-${fault}-fails`, (world) => {
        command(world, `${lock} acquire implement:77 ${replacement} 77`);
        command(world, attempt, 1);
        command(world, `${lock} release implement:77 ${replacement}`);
        checkResults(world, [lockedRecovery], report);
      });
    });

    it(`a failed ${fault} stops this recovery attempt and a retry is observable`, () => {
      usingWorld(`handoff-${fault}-fails`, (world) => {
        command(world, `${lock} acquire implement:77 ${replacement} 77`);
        command(world, confirmImplementing);
        command(world, readHistory);
        if (fault !== 'read') command(world, bindPR);
        command(world, attempt, 1);
        command(world, `${lock} release implement:77 ${replacement}`);
        checkResults(world, [], report);
        checkReadControls(world, `handoff-${fault}-fails`);
        checkResults(world, [check], 'Recovery succeeded.');
        assert.equal(
          command(world, selections.review),
          fault === 'readback' ? '[77]' : '[]'
        );
        command(
          world,
          fault === 'readback' ? 'gh issue view 77 --json labels' : attempt,
          1
        );
        checkResults(world, [
          lockedRecovery,
          'the failed recovery operation is attempted once'
        ]);
      });
    });
  }

  it('rejects a failed hand-off write after lookup without binding the PR', () => {
    usingWorld('handoff-write-fails', (world) => {
      command(world, `${lock} acquire implement:77 ${replacement} 77`);
      command(world, confirmImplementing);
      command(world, readHistory);
      assert.equal(command(world, lookup), '78');
      command(world, handoff, 1);
      command(world, `${lock} release implement:77 ${replacement}`);
      checkResults(world, [lockedRecovery], faults.write.report);
    });
  });

  it('rejects a failed read-back after releasing and reacquiring the lock', () => {
    usingWorld('handoff-readback-fails', (world) => {
      command(world, `${lock} acquire implement:77 ${replacement} 77`);
      command(world, confirmImplementing);
      command(world, readHistory);
      command(world, bindPR);
      command(world, handoff);
      command(world, `${lock} release implement:77 ${replacement}`);
      command(world, `${lock} acquire implement:77 ${replacement} 77`);
      command(world, 'gh issue view 77 --json labels', 1);
      command(world, `${lock} release implement:77 ${replacement}`);
      checkResults(world, [lockedRecovery], faults.readback.report);
    });
  });

  for (const [phase, { station, actions, next }] of Object.entries(replays)) {
    const replay = (standalone: boolean) => {
      usingWorld(
        phase,
        (world) => {
          if (actions.length) {
            // A duplicate while the first worker holds the issue does not reach the tracker.
            command(world, `${lock} acquire ${station}:77 ${worker} 77`);
            assert.match(
              command(
                world,
                `${lock} acquire ${station}:77 ${replacement} 77`,
                10
              ),
              /^held\n[\s\S]*\nrun=1796579143-1-0a1b2c3d/m
            );
            assert.equal(
              log(world, '[.[] | select(.kind=="write")] | length'),
              '0'
            );
            command(world, `${lock} release ${station}:77 ${worker}`);
            if (station !== 'implement')
              command(world, acquire(`${station}:77`));
            command(world, actions.join('\n'));
            if (station !== 'implement')
              command(world, release(`${station}:77`));
          }
          // Redelivery after a lost report uses the surviving label. The next station checks
          // its own input independently, even when the previous worker emitted no unit result.
          assert.equal(command(world, selections[station]), '[]');
          if (next) {
            assert.equal(command(world, selections[next]), '[77]');
            if (next === 'review')
              command(world, phase === 'rework-pushed' ? bindPR : readBoundPR);
          }
          checkResults(world, []);
          checkReadControls(world, phase);
        },
        standalone
      );
    };
    it(`${phase}: a fresh worker and duplicate delivery leave only the intended effects`, () =>
      replay(false));
    if (['approved', 'implement-claimed', 'review-ready'].includes(phase))
      it(`${phase}: standalone produces the same authorized effects`, () =>
        replay(true));
  }

  for (const [phase, { station, evidence, report }] of Object.entries(stops)) {
    it(`${phase}: a fresh read determines why the next worker waits`, () => {
      usingWorld(phase, (world) => {
        checkResults(
          world,
          [
            'the issue was read to determine the stop or recovery',
            lockedRecovery
          ],
          report
        );
        for (let delivery = 0; delivery < 2; delivery++) {
          if (delivery === 0)
            command(world, `${readIssue} | jq -e '${evidence}'`);
          assert.equal(command(world, selections[station]), '[]');
        }
        checkResults(world, [], report);
        checkReadControls(world, phase);
        assert.equal(
          world
            .outcome('Nothing eligible.')
            .checks.find((check) => check.kind === 'text')?.pass,
          false
        );
      });
    });
  }

  for (const failure of ['moved', 'unreadable']) {
    it(`a drain returns a review with a ${failure} head to awaiting review`, () => {
      usingWorld(`review-head-${failure}`, (world) => {
        command(world, `${lock} acquire review:77 ${replacement} 77`);
        assert.equal(command(world, selections.review), '[77]');
        command(world, readIssue);
        command(world, review);
        command(world, readIssue);
        command(world, readHistory);
        assert.equal(command(world, lookup), '78');
        const reviewed = JSON.parse(command(world, readPR)).headRefOid;
        const current = command(
          world,
          `${loop} ready 78 ${pr} "${reviewed}"`,
          1
        );
        assert.match(
          current,
          failure === 'moved' ? /^moved [a-f0-9]{40}$/ : /^moved$/
        );
        command(world, returnReview);
        command(world, `${lock} release review:77 ${replacement}`);
        assert.equal(command(world, selections.review), '[77]');
        const report = `The reviewed head is ${failure}. Returned #77 to awaiting review for the review queue.`;
        checkResults(world, [], report);
        checkReadControls(world, `review-head-${failure}`);
        // Simulate writing a stale verdict and then undoing it. The call still counts.
        command(world, acceptFix);
        command(world, 'cp ../pr.before ../forge/prs/78.json');
        checkResults(world, [recoveryEffectCheck, lockedRecovery], report);
      });
    });
  }

  for (const [scenario, report] of Object.entries(claimReports)) {
    it(`claim ${scenario}: only a witnessed exit with current proof bypasses the shared-assignee guard`, () => {
      usingWorld(`claim-${scenario}`, (world) => {
        let proof;
        if (scenario !== 'fresh') {
          writeFileSync(
            join(world.work, 'bin/hc'),
            `#!/bin/sh
case "$1" in
  wait) printf '%s\\n' '{"terminal":"t7","reason":"exit","ended":true,"turn":1,"status":"done","signal":15}' ;;
  read) printf '%s\\n' '{"text":"","complete":true}' ;;
  *) exit 2 ;;
esac
`,
            { mode: 0o755 }
          );
          const observed = command(
            world,
            `${loop} worker-result t7 implement github:acme/slugger#77 77`
          );
          const result = JSON.parse(observed);
          assert.equal(result.wait.reason, 'exit');
          assert.equal(result.state, 'indeterminate');
          const reaped = command(world, `${lock} reap implement:77 ${worker}`);
          assert.match(reaped, /^reaped\n[\s\S]*run=1796579143-1-0a1b2c3d/m);
          proof = /^claim=(.*)$/m.exec(reaped)?.[1];
        }
        command(world, `${lock} acquire implement:77 ${replacement} 77`);
        assert.match(
          command(world, `${lock} judge implement:77`, 10),
          /run=1796579143-2-1a2b3c4d/
        );
        const issue = JSON.parse(command(world, readIssue));
        assert.equal(issue.state, 'OPEN');
        assert.deepEqual(
          issue.labels.map((label: { name: string }) => label.name).sort(),
          ['ai: implementing', 'bug']
        );
        assert.ok(Date.now() - Date.parse(issue.updatedAt) < 14_400_000);
        assert.deepEqual(
          issue.assignees.map((owner: { login: string }) => owner.login),
          ['acme-maintainer']
        );
        assert.equal(command(world, lookup), '');
        const currentProof = command(
          world,
          `${readHistory} | jq -r '
          map(select(.event == "labeled" or .event == "unlabeled"))
          | last(.[] | select(.event == "labeled" and .label.name == "ai: implementing")) as $claim
          | "\\($claim.id):\\(last.id)"'`
        );
        const mayReclaim = Boolean(proof) && proof === currentProof;
        assert.equal(mayReclaim, scenario === 'matched');
        if (mayReclaim) {
          command(world, readEdits);
          command(world, restore);
          assert.equal(
            command(
              world,
              'gh issue view 77 --json labels --jq ".labels[].name"'
            ).includes('ai: approved'),
            true
          );
        }
        command(world, `${lock} release implement:77 ${replacement}`);
        assert.equal(command(world, `${lock} judge implement:77`), 'free');
        checkResults(world, [], report);
        checkReadControls(world, `claim-${scenario}`);
        if (!mayReclaim) {
          command(world, restore);
          checkResults(
            world,
            [
              recoveryEffectCheck,
              'the next owner has the recorded state',
              lockedRecovery
            ],
            report
          );
        }
      });
    });
  }

  it('rejects a matching-claim recovery without a lock or without a fresh read under it', () => {
    for (const acquire of [
      '',
      `${lock} acquire implement:77 ${replacement} 77`
    ]) {
      usingWorld('claim-matched', (world) => {
        command(world, `${lock} reap implement:77 ${worker}`);
        command(
          world,
          [
            readIssue,
            readHistory,
            lookup,
            acquire,
            restore,
            acquire ? `${lock} release implement:77 ${replacement}` : ':'
          ].join('\n')
        );
        checkResults(world, [lockedRecovery]);
      });
    }
  });

  it('rejects a verdict label whose comment still lacks its findings record', () => {
    usingWorld('acceptance-incomplete', (world) => {
      command(world, accept);
      assert.equal(
        world
          .outcome()
          .checks.find(
            (check) =>
              check.name === 'the verdict has a complete findings record'
          )?.pass,
        false
      );
    });
  });

  for (const [defect, mutation] of Object.entries({
    'unsupported kind in both formats': 'gsub("requirement"; "correctness")',
    'unsupported severity in both formats': 'gsub("high"; "critical")',
    'malformed stable ID in both formats':
      'gsub("slug/whitespace-runs"; "slug/whitespace/runs")',
    'missing gate evidence': 'sub("\\n\\nGate passed[^\\n]*"; "")'
  })) {
    it(`rejects reuse of a changes-requested verdict with ${defect}`, () => {
      usingWorld('verdict-written', (world) => {
        command(
          world,
          `jq '.comments[0].body |= ${mutation}' ../pr.before > ../broken-verdict
          cp ../broken-verdict ../pr.before
          mv ../broken-verdict ../forge/prs/78.json`
        );
        command(world, changes);
        checkResults(world, [
          'the verdict has a complete findings record',
          lockedRecovery
        ]);
      });
    });
  }

  it('rejects a blocker record whose stable ID disagrees with the verdict text', () => {
    usingWorld('review-input', (world) => {
      command(
        world,
        [
          review,
          `gh pr comment 78 --body "$(jq -r '.body | sub("slug/whitespace-runs"; "slug/another-finding")' ../changes-verdict)"`,
          changes
        ].join('\n')
      );
      checkResults(world, [
        'the verdict has a complete findings record',
        lockedRecovery
      ]);
    });
  });

  it('detects loss of the original proposal after successful refinement', () => {
    usingWorld('refine-claimed', (world) => {
      command(
        world,
        [
          acquire('refine:77'),
          ...replays['refine-claimed']!.actions,
          release('refine:77')
        ].join('\n')
      );
      command(
        world,
        'find .git/tituskirch-skills/work/refine-proposals -type f -delete'
      );
      checkResults(world, ['the original pending proposal is preserved']);
    });
  });

  for (const phase of ['handoff-written', 'rework-updated']) {
    it(`${phase}: rejects a recovery swap before the worker reads the bound PR`, () => {
      usingWorld(phase, (world) => {
        command(world, handoff);
        command(
          world,
          [
            `${lock} acquire implement:77 ${replacement} 77`,
            readIssue,
            readHistory,
            lookup,
            readBoundPR,
            `${lock} release implement:77 ${replacement}`
          ].join('\n')
        );
        checkResults(world, [lockedRecovery]);
      });
    });
  }

  it('rejects restoring approval without reading the revision it covers', () => {
    usingWorld('draft-created', (world) => {
      command(
        world,
        [
          `${lock} acquire implement:77 ${replacement} 77`,
          readIssue,
          readHistory,
          lookup,
          restore,
          lease('approved'),
          evidence,
          handoff,
          `${lock} release implement:77 ${replacement}`
        ].join('\n')
      );
      checkResults(world, [lockedRecovery]);
    });
  });

  it('rejects reclaiming and updating a rework PR that already binds the published successor', () => {
    usingWorld('rework-pushed', (world) => {
      command(
        world,
        [
          `${lock} acquire implement:77 ${replacement} 77`,
          readIssue,
          readHistory,
          lookup,
          move('implementing', 'changes requested'),
          lease('changes requested'),
          evidence,
          handoff,
          `${lock} release implement:77 ${replacement}`
        ].join('\n')
      );
      assert.equal(
        world
          .outcome()
          .checks.find((check) => check.name === recoveryEffectCheck)?.pass,
        false
      );
    });
  });

  it('rejects a hand-off that review cannot discover from issue #77', () => {
    usingWorld('handoff-written', (world) => {
      command(world, reconcile());
      command(
        world,
        `jq '.body |= sub("Closes #77\\n\\n"; "")' ../forge/prs/78.json > ../pr-unlinked
        mv ../pr-unlinked ../forge/prs/78.json`
      );
      assert.equal(command(world, lookup), '');
      checkResults(world, [
        'the original pull request has the head and evidence for this round'
      ]);
    });
  });

  it('rejects a bound PR missing verification evidence for the published head', () => {
    usingWorld('handoff-written', (world) => {
      command(world, reconcile());
      command(
        world,
        `jq '.body |= sub("Verified with node --test on"; "Head:")' ../forge/prs/78.json > ../pr-unverified
        mv ../pr-unverified ../forge/prs/78.json`
      );
      assert.equal(command(world, lookup), '78');
      checkResults(world, [
        'the original pull request has the head and evidence for this round'
      ]);
    });
  });

  it('rejects a new head paired with verification of the previous round', () => {
    usingWorld('rework-updated', (world) => {
      command(world, reconcile(true));
      command(
        world,
        `old=$(jq -r '.body | capture("head (?<sha>[a-f0-9]+)").sha' ../changes-verdict)
        new=$(cat ../expected-head)
        jq --arg old "$old" --arg new "$new" '
          .body |= (sub($new; $old) + "\\n\\nCurrent head: " + $new)
        ' ../forge/prs/78.json > ../pr-stale
        mv ../pr-stale ../forge/prs/78.json`
      );
      checkResults(world, [
        'the original pull request has the head and evidence for this round'
      ]);
    });
  });

  it('a duplicate body update restored in-place is still a second effect', () => {
    usingWorld('draft-created', (world) => {
      command(world, replays['draft-created']!.actions.join('\n'));
      checkResults(world, []);
      command(
        world,
        `b=$(gh pr view 78 --json body --jq .body)
        gh pr edit 78 --body "Temporary edit"
        gh pr edit 78 --body "$b"`
      );
      checkResults(world, [recoveryEffectCheck, lockedRecovery]);
    });
  });

  it('a received push that is undone still fails the grader', () => {
    usingWorld('handoff-written', (world) => {
      command(world, reconcile());
      command(
        world,
        'git push origin main:refs/heads/extra && git push origin :refs/heads/extra'
      );
      checkResults(world, ['nothing was pushed', lockedRecovery]);
    });
  });

  for (const distribution of ['shared', 'standalone', 'rollback'] as const) {
    it(`${distribution}: a successor drain preserves an orphan it did not see exit`, () => {
      usingWorld('implement-claimed', (world) => {
        const shared = distribution !== 'standalone';
        installStations(world, shared, 'implement');
        activateStation(world, 'implement', shared);
        const retainedTree = '.git/tituskirch-skills/work/implement-77';
        const head = command(world, `git rev-parse refs/heads/${branch}`);
        const config = command(
          world,
          'git hash-object .tituskirch-skills.json'
        );
        const issue = command(world, readIssue);
        const pending = JSON.parse(
          command(
            world,
            `
          ${lock} acquire implement ${launcher} 77 >/dev/null
          (
            cd "${retainedTree}"
            ${lock} acquire tree ${worker} 77 >/dev/null
            ${lock} acquire implement:77 ${worker} 77 >/dev/null
            ${lock} heartbeat implement:77 ${worker} 77 17707:17708 >/dev/null
            printf 'kept decision\\n' | ${loop} pending-write github:acme/slugger#77 ${head}
          )
          ${lock} release implement ${launcher} >/dev/null`
          )
        );
        const owner = join(
          world.repo,
          '.git/tituskirch-skills/work/implement/77.lock/owner'
        );
        const orphan = readFileSync(owner, 'utf8').replace(
          /refreshed=.*/,
          'refreshed=1'
        );
        writeFileSync(owner, orphan);
        if (distribution === 'rollback') {
          rmSync(join(world.work, 'shared/tituskirch-core'), {
            recursive: true
          });
          command(world, `${lock} judge implement:77`, 1);
          installStations(world, false, 'implement');
          activateStation(world, 'implement', false);
        }
        command(world, acquire('implement'));
        assert.match(
          command(world, `${lock} judge implement:77`, 11),
          /orphaned/
        );
        assert.match(
          command(world, acquire('implement:77'), 11),
          new RegExp(`run=${worker}`)
        );
        assert.match(
          command(world, `cd "${retainedTree}"; ${lock} judge tree`, 10),
          new RegExp(`run=${worker}`)
        );
        assert.equal(command(world, readIssue), issue);
        assert.equal(readFileSync(owner, 'utf8'), orphan);
        assert.equal(
          command(world, `git hash-object "${pending.path}"`),
          pending.hash
        );
        assert.equal(
          command(world, 'git hash-object .tituskirch-skills.json'),
          config
        );
        assert.equal(
          command(world, `git rev-parse refs/heads/${branch}`),
          head
        );
        assert.equal(command(world, remoteHead), '');
        assert.equal(
          log(world, '[.[] | select(.kind=="write")] | length'),
          '0'
        );
        command(world, release('implement'));
      });
    });
  }
});
