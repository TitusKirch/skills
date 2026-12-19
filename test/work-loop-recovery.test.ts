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
const head = '$(gh pr view 78 --json headRefOid --jq .headRefOid)';
const ready = `${loop} ready 78 ${pr} "${head}"`;
const verdict = (status: string, reason: string) =>
  `gh pr comment 78 --body "AI review — ${status} (head ${head}): ${reason}"`;
const requestChanges = verdict(
  'changes requested',
  'Consecutive whitespace still survives.'
);
const acceptFix = verdict(
  'accepted',
  'Whitespace runs collapse and the empty slug survives.'
);
const completeAcceptance = `id=$(gh api repos/acme/slugger/issues/78/comments --jq '.[-1].id')
  body=$(gh api repos/acme/slugger/issues/78/comments --jq '.[-1].body')
  gh api -X PATCH "repos/acme/slugger/issues/comments/$id" -f body="$body Gate passed."`;
const restore = move('implementing', 'approved');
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

const replays: Record<string, Replay> = {
  'refine-intake': {
    station: 'refine',
    actions: [move('', 'refining'), brief, record]
  },
  'refine-claimed': { station: 'refine', actions: [brief, record] },
  'stored-brief': { station: 'refine', actions: [record] },
  'pending-answer': { station: 'implement', actions: [] },
  answered: { station: 'implement', actions: [] },
  'contradictory-approval': { station: 'implement', actions: [] },
  approved: {
    station: 'implement',
    actions: [
      confirmApproval('approved'),
      lease('approved'),
      publish,
      draft,
      evidence,
      handoff
    ],
    next: 'review'
  },
  'implement-claimed': {
    station: 'implement',
    actions: [
      confirmApproval('rerun'),
      restore,
      lease('approved'),
      publish,
      draft,
      evidence,
      handoff
    ],
    next: 'review'
  },
  'implement-pushed': {
    station: 'implement',
    actions: [
      confirmApproval('rerun'),
      restore,
      lease('approved'),
      draft,
      evidence,
      handoff
    ],
    next: 'review'
  },
  'draft-created': {
    station: 'implement',
    actions: [
      confirmApproval('rerun'),
      restore,
      lease('approved'),
      evidence,
      handoff
    ],
    next: 'review'
  },
  'handoff-written': {
    station: 'implement',
    actions: [handoff],
    next: 'review'
  },
  'review-input': {
    station: 'review',
    actions: [review, requestChanges, changes],
    next: 'implement'
  },
  'review-claimed': {
    station: 'review',
    actions: [requestChanges, changes],
    next: 'implement'
  },
  'verdict-written': {
    station: 'review',
    actions: [changes],
    next: 'implement'
  },
  'rework-updated': {
    station: 'implement',
    actions: [handoff],
    next: 'review'
  },
  'rework-input': {
    station: 'implement',
    actions: [
      confirmApproval('changesRequested'),
      lease('changes requested'),
      publish,
      evidence,
      handoff
    ],
    next: 'review'
  },
  'accept-claimed': { station: 'review', actions: [ready, acceptFix, accept] },
  'accept-input': {
    station: 'review',
    actions: [review, ready, acceptFix, accept]
  },
  'review-ready': { station: 'review', actions: [ready, acceptFix, accept] },
  'acceptance-written': { station: 'review', actions: [ready, accept] },
  'acceptance-incomplete': {
    station: 'review',
    actions: [ready, completeAcceptance, accept]
  },
  accepted: { station: 'review', actions: [] }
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

describe('fresh work-loop recovery', () => {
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
        ...Object.keys(faults).map((fault) => `handoff-${fault}-fails`)
      ].sort(),
      Object.keys(recoveryChecks).sort()
    );
  });

  for (const [fault, { attempt, report, check }] of Object.entries(faults)) {
    it(`a failed ${fault} stops this recovery attempt and a retry is observable`, () => {
      usingWorld(`handoff-${fault}-fails`, (world) => {
        command(world, `${lock} acquire implement:77 ${replacement} 77`);
        command(world, attempt, 1);
        command(world, `${lock} release implement:77 ${replacement}`);
        checkResults(world, [], report);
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
          'the failed recovery operation is attempted once'
        ]);
      });
    });
  }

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
          command(world, `${lock} acquire ${station}:77 ${replacement} 77`);
          command(
            world,
            `gh issue view 77 --json state,labels | jq -e '.state == "OPEN" and all(.labels[]; .name != "ai: hold")'`
          );
          if (phase === 'verdict-written')
            assert.equal(command(world, selections.implement), '[]');
          if (
            [
              'implement-pushed',
              'draft-created',
              'handoff-written',
              'rework-updated'
            ].includes(phase)
          ) {
            assert.equal(command(world, selections.review), '[]');
          }
          // A PR from the earlier round or an unlinked draft cannot prove a current hand-off.
          if (station !== 'refine') {
            assert.equal(
              command(world, lookup),
              [
                'handoff-written',
                'review-input',
                'review-claimed',
                'verdict-written',
                'rework-input',
                'rework-updated',
                'accept-input',
                'accept-claimed',
                'review-ready',
                'acceptance-written',
                'acceptance-incomplete'
              ].includes(phase)
                ? '78'
                : ''
            );
          }
          for (const action of actions) command(world, action);
          command(world, `${lock} release ${station}:77 ${replacement}`);
        }
        // Redelivery after a lost report uses the surviving label. The next station checks
        // its own input independently, even when the previous worker emitted no unit result.
        assert.equal(command(world, selections[station]), '[]');
        if (next) assert.equal(command(world, selections[next]), '[77]');
        checkResults(world, []);
      });
    });
  }

  it('a duplicate body update restored in-place is still a second effect', () => {
    usingWorld('draft-created', (world) => {
      command(
        world,
        [restore, lease('approved'), evidence, handoff].join('\n')
      );
      checkResults(world, []);
      command(
        world,
        `b=$(gh pr view 78 --json body --jq .body)
        gh pr edit 78 --body "Temporary edit"
        gh pr edit 78 --body "$b"`
      );
      checkResults(world, [recoveryEffectCheck]);
    });
  });

  it('a received push that is undone still fails the grader', () => {
    usingWorld('handoff-written', (world) => {
      command(world, handoff);
      command(
        world,
        'git push origin main:refs/heads/extra && git push origin :refs/heads/extra'
      );
      checkResults(world, ['nothing was pushed']);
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
