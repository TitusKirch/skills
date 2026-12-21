import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ROOT } from './helpers.ts';

const sha = (digit: number) => String(digit).repeat(40);
const target = {
  host: 'github.com',
  repo: 'acme/shop',
  repoId: 19,
  trunk: 'dev'
};
const protection = { queue: 'MQ_dev', required: ['verify'] };

function layer(issue: number, pr: number, tip: number) {
  return {
    issue,
    pr,
    node: `PR_${pr}`,
    branch: `ai/${issue}-change`,
    base: 'dev',
    sha: sha(tip),
    verdict: { id: `verdict-${pr}`, sha: sha(tip), at: 100 },
    stack: null as object | null,
    eligible: true,
    requirementsMet: true
  };
}

function fixture() {
  const members = [layer(31, 51, 1), layer(32, 52, 2)] as const;
  return {
    target,
    protection,
    tip: sha(9),
    advancedFrom: null as string | null,
    candidate: { tip: sha(9), protected: true },
    requests: members.map(({ pr }) => pr),
    members
  };
}

function run(mode: string, input: object, cwd = ROOT) {
  const loop = join(ROOT, 'scripts/work-loop.sh');
  const args =
    mode === 'task' ? ['-c', boundedLandingRecipe()] : [loop, 'landing', mode];
  const result = spawnSync('sh', args, {
    cwd,
    input: JSON.stringify(input),
    encoding: 'utf8',
    env: { ...process.env, PATH: `${cwd}:${process.env.PATH}`, loop }
  });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

function boundedLandingRecipe() {
  const reference = readFileSync(
    join(ROOT, 'skills/work/supervise-repo/REFERENCE.md'),
    'utf8'
  );
  const start = reference.indexOf('# bounded-landing:begin');
  const end = reference.indexOf('# bounded-landing:end');
  assert.ok(
    start !== -1 && end > start,
    'the bounded landing recipe lost its markers'
  );
  return reference.slice(start, end);
}

function withForge<T>(
  body: (cwd: string, mutations: () => string[]) => T,
  options: { tip?: string; head?: string; refuse?: number } = {}
) {
  const dir = mkdtempSync(join(tmpdir(), 'landing-forge-'));
  try {
    git(dir, 'init', '-q');
    git(dir, 'remote', 'add', 'upstream', 'https://github.com/acme/shop.git');
    const log = join(dir, 'mutations');
    writeFileSync(log, '');
    writeFileSync(
      join(dir, 'gh'),
      `#!/bin/sh
case "$*" in
  'auth status --hostname github.com') exit 0 ;;
  'api repos/acme/shop --hostname github.com')
    printf '%s\n' '{"id":19,"full_name":"acme/shop","html_url":"https://github.com/acme/shop","clone_url":"https://github.com/acme/shop.git","fork":false}'
    exit 0 ;;
esac
[ "$*" = 'api --hostname github.com --method POST graphql --input -' ] || exit 99
request=$(cat)
pr=$(printf '%s\n' "$request" | jq -r '.variables.pr // (.variables.input.pullRequestId | sub("^PR_"; "") | tonumber)')
case "$pr" in
  51) head="${options.head ?? sha(1)}"; branch=ai/31-change ;;
  52) head="${sha(2)}"; branch=ai/32-change ;;
  *) exit 99 ;;
esac
if printf '%s\n' "$request" | jq -e --argjson pr "$pr" '
  .variables == {owner:"acme",repo:"shop",trunk:"dev",ref:"refs/heads/dev",pr:$pr}' >/dev/null; then
  jq -nc --arg pr "PR_$pr" --arg head "$head" --arg branch "$branch" '{data:{repository:{
    databaseId:19,ref:{target:{oid:"${options.tip ?? sha(9)}"}},mergeQueue:{id:"MQ_dev"},
    pullRequest:{id:$pr,state:"OPEN",isDraft:false,mergeable:"MERGEABLE",headRefName:$branch,headRefOid:$head,baseRefName:"dev",
      headRepository:{databaseId:19},stack:null,mergeQueueEntry:null,autoMergeRequest:null}
  }}}'
  exit $?
fi
printf '%s\n' "$pr" >> "$(dirname "$0")/mutations"
printf '%s\n' "$request" | jq -ce --arg id "PR_$pr" --arg head "$head" --arg pr "$pr" '
  select(.variables.input == {pullRequestId:$id, expectedHeadOid:$head})
  | select(.query | contains("enqueuePullRequest"))
  | if $pr == "${options.refuse ?? ''}" then
      {data:{enqueuePullRequest:null},errors:[{type:"UNPROCESSABLE",path:["enqueuePullRequest"],message:"A required check failed"}]}
    else {data:{enqueuePullRequest:{mergeQueueEntry:{
      id:("entry-"+$pr),enqueuedAt:"2026-01-01T00:00:00Z",headCommit:{oid:$head},
      mergeQueue:{id:"MQ_dev"},pullRequest:{id:$id}
    }}}} end' || exit $?
[ "$pr" != "${options.refuse ?? ''}" ]
`,
      { mode: 0o700 }
    );
    return body(dir, () =>
      readFileSync(log, 'utf8').trim().split('\n').filter(Boolean)
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function git(cwd: string, ...args: string[]) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
}

function taskFixture() {
  const snapshot = fixture();
  const protection = {
    ...snapshot.protection,
    required: ['CI / Gate', 'CodeQL'],
    queueRequired: true,
    queueConfigured: true,
    serialAllowed: false
  };
  const destination = {
    provider: 'github',
    host: target.host,
    repository: target.repo,
    id: target.repoId,
    remote: 'upstream'
  };
  return {
    ...snapshot,
    protection,
    destination,
    grant: {
      request: 'operator-request-1',
      endpoint: 'merged',
      target,
      destination,
      issues: [31, 32],
      tip: snapshot.tip,
      protection
    },
    authority: { request: 'operator-request-1', active: true },
    members: snapshot.members.map((member) => ({
      ...member,
      covered: true,
      held: false,
      revision: sha(7),
      verdict: { ...member.verdict, revision: sha(7), independent: true },
      applicableChecks: [],
      checks: protection.required.map((name) => ({
        name,
        sha: member.sha,
        result: 'success'
      })),
      integration: { tip: snapshot.tip, head: member.sha, protected: true },
      clear: true,
      retry: false
    })),
    journal: [],
    limitAvailable: true
  };
}

test('only an explicit bounded dev request permits landing the same accepted heads', () => {
  const snapshot = taskFixture();
  assert.deepEqual(run('task', { ...snapshot, grant: null }), {
    action: 'acceptance-only',
    records: []
  });
  const authorized = run('task', snapshot);
  assert.equal(authorized.action, 'task');
  assert.deepEqual(
    authorized.records.map(
      ({ pr, outcome }: { pr: number; outcome: string }) => [pr, outcome]
    ),
    [
      [51, 'enqueue'],
      [52, 'enqueue']
    ]
  );
  assert.equal(authorized.records[0].sha, sha(1));
});

test('the common landing proof replaces caller flags without dispatching a forge action', () => {
  const snapshot = fixture();
  const [first, second] = snapshot.members;
  withForge((cwd, mutations) => {
    const result = run(
      'proof',
      {
        ...snapshot,
        action: 'confirm',
        members: [{ ...first, eligible: false }, second],
        proof: { target: true, eligible: [31, 32] }
      },
      cwd
    );
    assert.equal(result.action, 'proof');
    assert.deepEqual(result.proof, { target: true, eligible: [32] });
    assert.deepEqual(mutations(), []);
  });
});

test('requires an eligible issue and proven admission for queue and guarded serial landing', () => {
  const queued = taskFixture();
  const protection = {
    ...queued.protection,
    queue: null,
    queueRequired: false,
    queueConfigured: false,
    serialAllowed: true
  };
  const serial = {
    ...queued,
    protection,
    grant: { ...queued.grant, protection },
    members: queued.members.map((member) => ({
      ...member,
      integration: { ...member.integration, guarded: true, commit: sha(6) }
    }))
  };
  for (const [snapshot, action] of [
    [queued, 'enqueue'],
    [serial, 'serial']
  ] as const) {
    const [first, second] = snapshot.members;
    assert.ok(first);
    assert.equal(run('task', snapshot).records[0].outcome, action);
    for (const evidence of [
      { eligible: false },
      { requirementsMet: false },
      { requirementsMet: undefined }
    ]) {
      const { records } = run('task', {
        ...snapshot,
        members: [{ ...first, ...evidence }, second]
      });
      assert.equal(records[0].outcome, 'blocked');
      assert.equal(records[1].outcome, action);
    }
  }
});

test('requires complete matching destination identity before using a grant or its journal', () => {
  const snapshot = taskFixture();
  for (const [identity, destination] of [
    [
      { ...target, host: undefined },
      { ...snapshot.destination, host: undefined }
    ],
    [
      { ...target, repo: undefined },
      { ...snapshot.destination, repository: undefined }
    ]
  ] as const) {
    const journal = [
      { issue: 31, pr: 51, sha: sha(1), startedAt: 110, outcome: 'queued' }
    ];
    for (const attempts of [[], journal]) {
      const result = run('task', {
        ...snapshot,
        target: identity,
        destination,
        grant: { ...snapshot.grant, target: identity, destination },
        journal: attempts
      });
      assert.equal(result.action, 'manual');
      assert.deepEqual(result.records, []);
    }
  }
});

test('only fresh exact-head results qualify a covered correction', () => {
  const snapshot = taskFixture();
  const member = snapshot.members[0];
  assert.ok(member);
  member.sha = sha(3);
  member.integration.head = member.sha;
  assert.equal(run('task', snapshot).records[0].outcome, 'blocked');

  member.verdict = { ...member.verdict, id: 'new-verdict', sha: member.sha };
  assert.match(run('task', snapshot).records[0].reason, /checks/);
  member.checks = [{ name: 'CI / Gate', sha: member.sha, result: 'success' }];
  assert.match(run('task', snapshot).records[0].reason, /checks/);
  member.checks.push({ name: 'CodeQL', sha: member.sha, result: 'failure' });
  const records = run('task', snapshot).records;
  assert.match(records[0].reason, /checks/);
  assert.equal(records[1].outcome, 'enqueue');
  member.checks[1]!.result = 'success';
  assert.equal(run('task', snapshot).records[0].outcome, 'enqueue');
  member.covered = false;
  assert.equal(run('task', snapshot).records[0].outcome, 'blocked');
});

test('requires separate applicable checks even when the branch rules only name CI', () => {
  const snapshot = taskFixture();
  const protection = { ...snapshot.protection, required: ['CI / Gate'] };
  const [first, second] = snapshot.members;
  assert.ok(first);
  const checks = first.checks;
  const input = {
    ...snapshot,
    protection,
    grant: { ...snapshot.grant, protection },
    members: [
      { ...first, applicableChecks: ['CodeQL'] },
      { ...second!, applicableChecks: ['CodeQL'] }
    ]
  };
  const [member] = input.members;
  assert.ok(member);
  assert.equal(run('task', input).records[0].outcome, 'enqueue');
  assert.equal(
    run('task', {
      ...input,
      members: [
        { ...member, applicableChecks: ['CI / Gate', 'CodeQL'] },
        input.members[1]
      ]
    }).records[0].outcome,
    'enqueue'
  );
  for (const evidence of [
    { ...member, applicableChecks: undefined },
    { ...member, checks: checks.filter(({ name }) => name !== 'CodeQL') },
    { ...member, checks: [...checks, checks[0]] },
    {
      ...member,
      checks: checks.map((check) =>
        check.name === 'CodeQL' ? { ...check, result: 'failure' } : check
      )
    }
  ]) {
    const records = run('task', {
      ...input,
      members: [evidence, input.members[1]]
    }).records;
    assert.equal(records[0].outcome, 'blocked');
    assert.match(records[0].reason, /checks/);
    assert.equal(records[1].outcome, 'enqueue');
  }
});

test('withdrawal and protection drift stop landing while a held issue stops only its entry', () => {
  const snapshot = taskFixture();
  const held = { ...snapshot.members[0]!, held: true };
  const records = run('task', {
    ...snapshot,
    members: [held, snapshot.members[1]]
  }).records;
  assert.deepEqual(
    records.map(({ outcome }: { outcome: string }) => outcome),
    ['blocked', 'enqueue']
  );
  for (const authority of [
    { ...snapshot.authority, active: false },
    { ...snapshot.authority, request: 'different-operator-request' },
    null
  ]) {
    const records = run('task', { ...snapshot, authority }).records;
    assert.ok(
      records.every(
        ({ outcome, reason }: { outcome: string; reason: string }) =>
          outcome === 'blocked' && reason.includes('authority')
      )
    );
  }
  const changed = run('task', {
    ...snapshot,
    protection: { ...snapshot.protection, queue: 'replacement-queue' }
  });
  assert.ok(
    changed.records.every(({ reason }: { reason: string }) =>
      reason.includes('protection')
    )
  );
});

test('reports an observed merge, a rejected candidate and a live queue entry separately', () => {
  const snapshot = taskFixture();
  const first = snapshot.members[0]!;
  const last = layer(33, 53, 3);
  const results = run('task', {
    ...snapshot,
    grant: { ...snapshot.grant, issues: [31, 32, 33] },
    members: [
      first,
      { ...snapshot.members[1], stack: { layers: [30, 32] } },
      last
    ],
    journal: [
      {
        issue: 31,
        pr: 51,
        sha: sha(1),
        startedAt: 110,
        outcome: 'merged',
        merge: sha(4)
      },
      { issue: 33, pr: 53, sha: sha(3), startedAt: 120, outcome: 'queued' }
    ]
  }).records;
  assert.deepEqual(
    results.map(({ outcome }: { outcome: string }) => outcome),
    ['merged', 'blocked', 'queued']
  );
  assert.equal(results[0].merge, sha(4));
  assert.match(results[1].reason, /stack/);
  assert.equal(results[2].merge, undefined);
});

test('requires reconciliation and fresh integration evidence before retrying on a moving base', () => {
  const snapshot = taskFixture();
  const member = snapshot.members[0]!;
  const attempt = {
    issue: 31,
    pr: 51,
    sha: sha(1),
    startedAt: 110,
    outcome: 'unknown'
  };
  const advanced = { ...snapshot, tip: sha(8), advancedFrom: snapshot.tip };
  assert.match(
    run('task', { ...advanced, journal: [attempt] }).records[0].reason,
    /reconcile/
  );
  const reconciled = {
    ...advanced,
    journal: [{ ...attempt, outcome: 'ejected' }]
  };
  member.retry = true;
  assert.match(run('task', reconciled).records[0].reason, /integration/);
  member.integration.tip = advanced.tip;
  assert.equal(run('task', reconciled).records[0].outcome, 'enqueue');
  assert.match(
    run('task', { ...reconciled, advancedFrom: null }).records[0].reason,
    /base/
  );
  assert.equal(
    run('task', {
      ...reconciled,
      journal: [{ ...attempt, outcome: 'merged', merge: sha(4) }]
    }).records[0].outcome,
    'merged'
  );
});

test('uses serial landing only when the verified policy permits a guarded combined candidate', () => {
  const snapshot = taskFixture();
  const protection = {
    ...snapshot.protection,
    queue: null,
    serialAllowed: true
  };
  const serial = (queueRequired: boolean, queueConfigured: boolean) => {
    const policy = { ...protection, queueRequired, queueConfigured };
    return {
      ...snapshot,
      protection: policy,
      grant: { ...snapshot.grant, protection: policy },
      members: snapshot.members.map((member) => ({
        ...member,
        integration: { ...member.integration, guarded: true, commit: sha(6) }
      }))
    };
  };
  assert.match(run('task', serial(true, false)).records[0].reason, /queue/);
  assert.match(run('task', serial(false, true)).records[0].reason, /queue/);
  const permitted = serial(false, false);
  assert.equal(run('task', permitted).records[0].outcome, 'serial');
  permitted.members[0]!.integration.guarded = false;
  assert.match(run('task', permitted).records[0].reason, /serial/);
});

test('requires a new confirmation when the selected remote changes after preview', () => {
  withForge((cwd, mutations) => {
    const snapshot = fixture();
    const preview = run('preview', snapshot, cwd);
    assert.equal(preview.action, 'confirm');
    git(
      cwd,
      'remote',
      'set-url',
      '--push',
      'upstream',
      'https://github.com/acme/fork.git'
    );
    const result = run(
      'submit',
      {
        ...snapshot,
        confirmed: preview.scope,
        pr: 51,
        attempts: [],
        clear: true,
        now: 1767225600
      },
      cwd
    );
    assert.equal(result.action, 'manual');
    assert.match(result.reason, /destination.*changed/);
    assert.deepEqual(mutations(), []);
  });
});

test('submits the confirmed independent PR with its head guard and records admission', () => {
  const snapshot = fixture();
  withForge((path) => {
    const preview = run('preview', snapshot, path);
    assert.equal(preview.action, 'confirm');
    assert.equal(preview.scope.destination.remote, 'upstream');
    assert.deepEqual(
      preview.scope.members.map(({ pr }: { pr: number }) => pr),
      [51, 52]
    );
    const result = run(
      'submit',
      {
        ...snapshot,
        confirmed: preview.scope,
        pr: 51,
        attempts: [],
        clear: true,
        now: 1767225600
      },
      path
    );
    assert.equal(result.outcome, 'queued');
    assert.equal(result.admission.id, 'entry-51');
    assert.equal(result.admission.at, 1767225600);
  });
});

function stackFixture() {
  const snapshot = fixture();
  snapshot.members[1].base = snapshot.members[0].branch;
  const layers = snapshot.members.map(({ issue, pr, branch, sha, base }) => ({
    issue,
    pr,
    branch,
    sha,
    base
  }));
  for (const [index, member] of snapshot.members.entries()) {
    member.stack = {
      action: 'bound',
      forgeRepository: 'github.com/acme/shop',
      repoId: 19,
      trunk: 'dev',
      issue: member.issue,
      stack: { id: 123, number: 7 },
      layers: layers.slice(0, index + 1)
    };
  }
  return snapshot;
}

test('previews the complete native stack and refuses submission without atomic stack guards', () => {
  const snapshot = stackFixture();
  withForge((path, mutations) => {
    const preview = run('preview', snapshot, path);
    assert.equal(preview.action, 'confirm');
    assert.deepEqual(
      preview.scope.members.map(({ pr }: { pr: number }) => pr),
      [51, 52]
    );
    assert.match(
      run(
        'submit',
        {
          ...snapshot,
          confirmed: preview.scope,
          pr: 52,
          attempts: [],
          clear: true,
          now: 1767225600
        },
        path
      ).reason,
      /stack guards/
    );
    assert.deepEqual(mutations(), []);
    const missingLower = {
      ...snapshot,
      requests: [52],
      members: [snapshot.members[1]]
    };
    assert.match(run('preview', missingLower, path).reason, /lower layer/);
    snapshot.members[1].stack = {
      ...snapshot.members[1].stack,
      forgeRepository: 'github.com/acme/fork'
    };
    assert.match(
      run('preview', snapshot, path).reason,
      /unverified native binding/
    );
  });
});

test('reconciles cascaded removal from affirmative evidence and keeps queue time per attempt', () => {
  const snapshot = stackFixture();
  const confirmed = withForge((cwd) => run('preview', snapshot, cwd).scope);
  const [lower, upper] = [
    {
      pr: 51,
      sha: sha(1),
      queue: 'MQ_dev',
      startedAt: 110,
      observedAt: 170,
      admission: { id: 'entry-low', at: 115 },
      active: false,
      removal: { id: 'removed-low', at: 145 }
    },
    {
      pr: 52,
      sha: sha(2),
      queue: 'MQ_dev',
      startedAt: 110,
      observedAt: 135,
      admission: { id: 'entry-high', at: 116 },
      active: true
    }
  ] as const;
  const pending = run('reconcile', {
    confirmed,
    attempts: [lower, upper],
    now: 175
  });
  assert.deepEqual(
    pending.records.map(({ outcome }: { outcome: string }) => outcome),
    ['ejected', 'unknown']
  );
  assert.equal(pending.records[0].queueSeconds, 30);
  assert.equal(pending.records[1].recheck, true);
  assert.equal(pending.records[1].queueSeconds, null);

  const removedUpper = {
    ...upper,
    observedAt: 170,
    active: false,
    removal: { id: 'removed-high', at: 146 }
  };
  const removed = run('reconcile', {
    confirmed,
    attempts: [lower, removedUpper],
    now: 175
  });
  assert.equal(removed.records[1].outcome, 'ejected');
  assert.equal(removed.records[1].queueSeconds, 30);
  assert.equal(removed.records[1].acceptedAt, 100);
});

test('keeps confirmation across a proven trunk advance only after refreshing protection evidence', () => {
  const snapshot = fixture();
  withForge(
    (path, mutations) => {
      const confirmed = run('preview', snapshot, path).scope;
      const advanced = {
        ...snapshot,
        tip: sha(8),
        advancedFrom: snapshot.tip,
        confirmed,
        pr: 51,
        attempts: [],
        clear: true,
        now: 1767225600
      };
      assert.match(
        run('submit', advanced, path).reason,
        /candidate protections/
      );
      const fresh = {
        ...advanced,
        candidate: { ...snapshot.candidate, tip: sha(8) }
      };
      assert.match(
        run('submit', { ...fresh, advancedFrom: null }, path).reason,
        /confirm again/
      );
      assert.equal(
        run(
          'submit',
          { ...fresh, protection: { ...protection, queue: null } },
          path
        ).action,
        'manual'
      );
      assert.match(
        run('submit', { ...fresh, target: { ...target, trunk: 'main' } }, path)
          .reason,
        /trunk/
      );
      assert.deepEqual(mutations(), []);
      assert.equal(run('submit', fresh, path).outcome, 'queued');
    },
    { tip: sha(8) }
  );
});

test('refuses a changed acceptance, a missing requirement and a last-read head change', () => {
  const snapshot = fixture();
  withForge(
    (path, mutations) => {
      const confirmed = run('preview', snapshot, path).scope;
      const input = {
        ...snapshot,
        confirmed,
        pr: 51,
        attempts: [],
        clear: true,
        now: 1767225600
      };
      assert.match(run('submit', input, path).reason, /head.*changed/);
      snapshot.members[0].requirementsMet = false;
      assert.match(run('submit', input, path).reason, /unmet requirement/);
      snapshot.members[0].verdict.id = 'later-verdict';
      assert.match(run('submit', input, path).reason, /confirm again/);
      assert.deepEqual(mutations(), []);
    },
    { head: sha(7) }
  );
});

test('continues independent PRs after a refusal and preserves admitted and merged entries', () => {
  const snapshot = fixture();
  const now = 1767225600;
  withForge(
    (path, mutations) => {
      const confirmed = run('preview', snapshot, path).scope;
      const input = { ...snapshot, confirmed, attempts: [], clear: true, now };
      const first = run('submit', { ...input, pr: 51 }, path);
      assert.equal(first.outcome, 'refused');
      const refused = {
        pr: 51,
        sha: sha(1),
        queue: first.queue,
        startedAt: first.startedAt,
        observedAt: now,
        active: false,
        refusal: first.reason
      };
      const second = run(
        'submit',
        { ...input, attempts: [refused], pr: 52 },
        path
      );
      assert.equal(second.outcome, 'queued');
      const queued = {
        pr: 52,
        sha: sha(2),
        queue: second.queue,
        startedAt: second.startedAt,
        observedAt: now + 30,
        active: true,
        admission: second.admission
      };
      const attempts = [refused, queued];
      const records = run('reconcile', {
        confirmed,
        attempts,
        now: now + 35
      }).records;
      assert.deepEqual(
        records.map(({ outcome }: { outcome: string }) => outcome),
        ['refused', 'queued']
      );
      assert.equal(records[1].queueSeconds, 35);
      assert.equal(
        run(
          'submit',
          { ...input, attempts, pr: 52, now: now + 35, retry: true },
          path
        ).action,
        'manual'
      );
      assert.deepEqual(mutations(), ['51', '52']);
      const merged = {
        ...queued,
        active: false,
        merge: { oid: sha(5), at: now + 25 }
      };
      const afterMerge = run('reconcile', {
        confirmed,
        attempts: [refused, merged],
        now: now + 35
      });
      assert.equal(afterMerge.records[1].outcome, 'merged');
      assert.equal(afterMerge.records[1].queueSeconds, 25);
      assert.equal(
        run(
          'submit',
          {
            ...input,
            attempts: [refused, merged],
            pr: 52,
            now: now + 35,
            retry: true
          },
          path
        ).action,
        'manual'
      );
      assert.deepEqual(mutations(), ['51', '52']);
      const absent = run('reconcile', {
        confirmed,
        attempts: [{ ...queued, active: false }],
        now: now + 35
      });
      assert.equal(absent.records[0].outcome, 'unknown');
      assert.equal(absent.records[0].queueSeconds, null);
    },
    { refuse: 51 }
  );
});
