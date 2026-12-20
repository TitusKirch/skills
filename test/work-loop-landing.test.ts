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
  const result = spawnSync(
    'sh',
    [join(ROOT, 'scripts/work-loop.sh'), 'landing', mode],
    {
      cwd,
      input: JSON.stringify(input),
      encoding: 'utf8',
      env: { ...process.env, PATH: `${cwd}:${process.env.PATH}` }
    }
  );
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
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
