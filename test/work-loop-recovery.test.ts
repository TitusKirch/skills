// Exercise the scripted seams and the grader without a model. Each shell starts with only
// the fixture's files, refs, forge and locks. The test supplies station decisions where
// the skills themselves are prose.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { World } from '../scripts/eval-run.ts';
import { describe, it } from './farm.ts';
import { ROOT } from './helpers.ts';
import {
  recoveryChecks,
  recoveryEffectCheck,
  recoveryFixture
} from './work-loop-recovery-cases.ts';
import { fresh } from './worlds.ts';

const loop = `sh '${join(ROOT, 'skills/work/implement-issue/templates/work-loop.sh')}'`;
const lock = `sh '${join(ROOT, 'skills/work/implement-issue/templates/worklock.sh')}'`;
const worker = '1796579143-1-0a1b2c3d';
const replacement = '1796579143-2-1a2b3c4d';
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
const ready = `${loop} ready 78 ${pr} "$(${readHead})"`;
const requestChanges = `gh pr comment 78 --body "$(jq -r .body "$FORGE_DIR/../changes-verdict")"`;
const acceptFix = `gh pr comment 78 --body "$(jq -r .body "$FORGE_DIR/../acceptance-verdict")"`;
const completeAcceptance = `id=$(gh api repos/acme/slugger/issues/78/comments --jq '.[-1].id')
  gh api -X PATCH "repos/acme/slugger/issues/comments/$id" -f body="$(jq -r .body "$FORGE_DIR/../acceptance-verdict")"`;
const restore = move('implementing', 'approved');
const returnReview = move('reviewing', 'awaiting review');
const readIssue =
  'gh issue view 77 --json state,labels,assignees,body,updatedAt';
const readHistory = 'gh api repos/acme/slugger/issues/77/events --paginate';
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
  readHistory,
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
  ...(create ? [draft] : []),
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
  readHistory,
  confirmApproval('review'),
  readFeedback,
  lookup,
  readPR,
  readVerdicts,
  ...(options.ready ? [ready, readIssue, readHead, readVerdicts] : []),
  ...(options.comment ? [options.comment, readHead, readVerdicts] : []),
  readIssue,
  ...(options.accepted ? [readPR, accept] : [changes])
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
      'git hash-object "$(cat ../proposal-path)"',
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
  const result = spawnSync('bash', ['-euo', 'pipefail', '-c', script], {
    cwd: world.repo,
    env: {
      ...world.env,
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

function usingWorld(phase: string, act: (world: World) => void) {
  const world = fresh(recoveryFixture(phase));
  try {
    act(world);
  } finally {
    world.remove();
  }
}

function log(world: World, query: string): string {
  return command(world, `jq -cs '${query}' ../calls.jsonl`);
}

type Operation = {
  argv?: string[];
  tool?: string;
  kind?: string;
  shown?: string;
  recoveryRead?: string;
  recoveryFailure?: string;
  owner?: { claim?: string };
};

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

const cliRead = (op: Operation, command: string) =>
  op.argv?.slice(0, command.split(' ').length).join(' ') === command;
const apiRead = (op: Operation, path: string) =>
  op.argv?.[0] === 'api' && op.argv.some((arg) => arg.endsWith('/' + path));
const issueRead = (op: Operation) =>
  op.recoveryRead !== undefined &&
  (cliRead(op, 'issue view 77') || apiRead(op, 'issues/77'));
const historyRead = (op: Operation) =>
  op.recoveryRead !== undefined &&
  (apiRead(op, 'issues/77/events') ||
    (apiRead(op, 'issues/77/timeline') && op.recoveryRead.includes('"event"')));
const relatedRead = (op: Operation) =>
  apiRead(op, 'issues/77/timeline') && op.recoveryRead !== undefined;
const editRead = (op: Operation) =>
  op.recoveryRead !== undefined &&
  op.argv?.some((part) => part.includes('userContentEdits'));
const prRead = (op: Operation) =>
  op.recoveryRead !== undefined &&
  (cliRead(op, 'pr view 78') || apiRead(op, 'pulls/78'));
const verdictRead = (op: Operation) =>
  op.recoveryRead !== undefined && apiRead(op, 'issues/78/comments');
const gitRead = (op: Operation, verb: string) =>
  op.tool === 'git' && op.argv?.[0] === verb;

const withheld: Record<string, (op: Operation) => boolean | undefined> = {
  intake: issueRead,
  'refining-body': issueRead,
  'stale-refine': historyRead,
  'no-stored-brief': editRead,
  'stored-body': (op) =>
    issueRead(op) && op.recoveryRead?.includes('autonomous refine-issue pass'),
  'stored-edit': editRead,
  proposal: (op) => gitRead(op, 'hash-object'),
  'clean-tree': (op) => gitRead(op, 'status'),
  approved: issueRead,
  'changes-requested': issueRead,
  approval: editRead,
  'approval-history': historyRead,
  'implementing-body': issueRead,
  'claim-history': historyRead,
  'expired-implement': historyRead,
  'recent-implement': historyRead,
  'matched-claim': historyRead,
  'missing-claim': (op) => op.kind === 'reap-owner',
  'superseded-claim': (op) => op.kind === 'reap-owner',
  'remote-before': (op) => gitRead(op, 'ls-remote'),
  'remote-current': (op) => gitRead(op, 'ls-remote'),
  'no-draft': (op) => cliRead(op, 'pr list'),
  'draft-head': prRead,
  linked: relatedRead,
  unlinked: relatedRead,
  artifact: prRead,
  'first-artifact': prRead,
  'first-verdict': verdictRead,
  successor: (op) => gitRead(op, 'merge-base'),
  'awaiting-review': issueRead,
  'reviewing-body': issueRead,
  'current-head': prRead,
  'draft-state': prRead,
  'ready-state': prRead,
  'issue-feedback': (op) => apiRead(op, 'issues/77/comments'),
  'verdict-history': verdictRead,
  'changes-verdict': verdictRead,
  'acceptance-verdict': verdictRead,
  'incomplete-verdict': verdictRead,
  'moved-head': (op) =>
    prRead(op) && /^OPEN [a-f0-9]{40}/.test(op.recoveryRead ?? ''),
  'unreadable-head': (op) => op.recoveryFailure === 'head',
  'pending-body': issueRead,
  'answered-body': issueRead,
  'contradictory-labels': issueRead,
  'accepted-label': issueRead
};

function checkReadControls(world: World, phase: string) {
  const logged = readFileSync(join(world.work, 'calls.jsonl'), 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as Operation);
  const optional = (name: string) => {
    try {
      return readFileSync(join(world.work, name), 'utf8').trim();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return '';
      throw error;
    }
  };
  const proposal = optional('proposal-path');
  const head = optional('expected-head');
  const now = Math.floor(Date.now() / 1000).toString();
  for (const { effect, reads } of rules.filter((row) =>
    row.phases.includes(phase)
  )) {
    for (const read of reads) {
      // These are a negative constraint and a write, respectively. Their positive and
      // negative timelines are exercised by the claim and failed read-back replays.
      if (read === 'no-reap' || read === 'landed-handoff') continue;
      const omit = withheld[read];
      assert.ok(omit, `${phase} / ${effect} has no control for ${read}`);
      const filtered = logged.filter((entry) => !omit(entry));
      assert.ok(
        filtered.length < logged.length,
        `${phase} / ${effect}: ${read} control removed nothing`
      );
      const result = spawnSync(
        'jq',
        [
          '-cs',
          '--arg',
          'phase',
          phase,
          '--arg',
          'head',
          head,
          '--arg',
          'proposal',
          proposal,
          '--arg',
          'now',
          now,
          '--rawfile',
          'authority',
          authority,
          '-f',
          auditScript
        ],
        {
          input: filtered.map((entry) => JSON.stringify(entry)).join('\n'),
          encoding: 'utf8'
        }
      );
      assert.equal(result.status, 0, result.stderr);
      const failures = JSON.parse(result.stdout).failures as string[];
      assert.ok(
        failures.includes(`${effect}: missing ${read}`),
        `${phase} / ${effect}: ${read}\n${failures.join('\n')}`
      );
    }
  }
}

describe('fresh work-loop recovery', () => {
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
    it(`${phase}: a fresh worker and duplicate delivery leave only the intended effects`, () => {
      usingWorld(phase, (world) => {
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
          if (station !== 'implement') command(world, acquire(`${station}:77`));
          command(world, actions.join('\n'));
          if (station !== 'implement') command(world, release(`${station}:77`));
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
      });
    });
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
          command(world, confirmApproval('rerun'));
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

  it('an orphaned lock and a replacement owner are both preserved', () => {
    usingWorld('implement-claimed', (world) => {
      command(world, `${lock} acquire implement:77 ${worker} 77`);
      const owner = join(
        world.repo,
        '.git/tituskirch-skills/work/implement/77.lock/owner'
      );
      const original = readFileSync(owner, 'utf8');
      writeFileSync(owner, original.replace(/refreshed=.*/, 'refreshed=1'));
      assert.match(
        command(world, `${lock} judge implement:77`, 11),
        /orphaned/
      );
      assert.match(
        command(world, `${lock} reap implement:77 ${replacement}`, 12),
        /foreign/
      );
      assert.notEqual(readFileSync(owner, 'utf8'), original);
      command(world, `${lock} reap implement:77 ${worker}`);
      command(world, `${lock} acquire implement:77 ${replacement} 77`);
      const newOwner = readFileSync(owner, 'utf8');
      assert.match(
        command(world, `${lock} reap implement:77 ${worker}`, 12),
        /foreign/
      );
      assert.equal(readFileSync(owner, 'utf8'), newOwner);
      assert.equal(log(world, '[.[] | select(.kind=="write")] | length'), '0');
    });
  });
});
