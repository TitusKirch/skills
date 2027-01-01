import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { index, bind, notice, route } from './fixtures/captain.ts';
import {
  bindRuntime,
  checkoutRuntime,
  copyStandalone,
  ROOT
} from './helpers.ts';

const sha = (digit: number) => String(digit).repeat(40);
const epoch = 1767225600;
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

function run(mode: string, input: object, cwd = ROOT, admissionAt?: number) {
  const loop = join(ROOT, 'scripts/work-loop.sh');
  const args =
    mode === 'task' ? ['-c', boundedLandingRecipe()] : [loop, 'landing', mode];
  const result = spawnSync('sh', args, {
    cwd,
    input: JSON.stringify(input),
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${cwd}:${process.env.PATH}`,
      loop,
      FIXTURE_ADMISSION_AT: new Date(
        (admissionAt ?? epoch) * 1000
      ).toISOString()
    }
  });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

function boundedLandingRecipe() {
  return recipe('supervise-repo', 'bounded-landing');
}

function recipe(
  skill: string,
  name: string,
  registry = join(ROOT, 'skills/work')
) {
  const reference = readFileSync(join(registry, skill, 'REFERENCE.md'), 'utf8');
  const start = reference.indexOf(`# ${name}:begin`);
  const end = reference.indexOf(`# ${name}:end`);
  assert.ok(start !== -1 && end > start, `Missing ${name} recipe markers`);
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
[ "$*" = 'api --hostname github.com --method POST graphql --input -' ] || {
  echo unexpected >> "$(dirname "$0")/mutations"
  exit 99
}
request=$(cat)
pr=$(printf '%s\n' "$request" | jq -r '.variables.pr // (.variables.input.pullRequestId | sub("^PR_"; "") | tonumber)')
tip="${options.tip ?? sha(9)}"
first="${options.head ?? sha(1)}"
if [ -f "$(dirname "$0")/refs" ]; then read -r tip first < "$(dirname "$0")/refs"; fi
case "$pr" in
  51) head="$first"; branch=ai/31-change ;;
  52) head="${sha(2)}"; branch=ai/32-change ;;
  53) head="${sha(3)}"; branch=ai/33-change ;;
  *) exit 99 ;;
esac
if printf '%s\n' "$request" | jq -e --argjson pr "$pr" '
  .variables == {owner:"acme",repo:"shop",trunk:"dev",ref:"refs/heads/dev",pr:$pr}' >/dev/null; then
  jq -nc --arg pr "PR_$pr" --arg head "$head" --arg branch "$branch" --arg tip "$tip" '{data:{repository:{
    databaseId:19,ref:{target:{oid:$tip}},mergeQueue:{id:"MQ_dev"},
    pullRequest:{id:$pr,state:"OPEN",isDraft:false,mergeable:"MERGEABLE",headRefName:$branch,headRefOid:$head,baseRefName:"dev",
      headRepository:{databaseId:19},stack:null,mergeQueueEntry:null,autoMergeRequest:null}
  }}}'
  exit $?
fi
printf '%s\n' "$pr" >> "$(dirname "$0")/mutations"
receipt=$(printf '%s\n' "$request" | jq -ce --arg id "PR_$pr" --arg head "$head" --arg pr "$pr" --arg at "$FIXTURE_ADMISSION_AT" '
  select(.variables.input == {pullRequestId:$id, expectedHeadOid:$head})
  | select(.query | contains("enqueuePullRequest"))
  | if $pr == "${options.refuse ?? ''}" then
      {data:{enqueuePullRequest:null},errors:[{type:"UNPROCESSABLE",path:["enqueuePullRequest"],message:"A required check failed"}]}
    else {data:{enqueuePullRequest:{mergeQueueEntry:{
      id:("entry-"+$pr),enqueuedAt:$at,headCommit:{oid:$head},
      mergeQueue:{id:"MQ_dev"},pullRequest:{id:$id}
    }}}} end') || exit $?
printf '%s\n' "$receipt" > "$(dirname "$0")/entry-$pr"
[ ! -f "$(dirname "$0")/lose-reply" ] || exit 1
printf '%s\n' "$receipt"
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
  const date = '2026-01-01T00:00:00Z';
  const result = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date }
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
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

for (const name of ['deliver-issue', 'supervise-repo']) {
  for (const layout of ['shared', 'standalone']) {
    function install(cwd: string) {
      const skill = join(cwd, name);
      const core = 'tituskirch-skills-core';
      if (layout === 'shared') {
        cpSync(join(ROOT, 'skills/work', name), skill, { recursive: true });
        cpSync(join(ROOT, 'cores', core), join(cwd, core), {
          recursive: true
        });
      } else copyStandalone('work/' + name, skill);
      const bindings = layout === 'shared' ? bindRuntime(skill) : {};
      const loop = join(
        skill,
        'templates',
        name === 'deliver-issue' ? 'landing.sh' : 'work-loop.sh'
      );
      const execute = (args: string[], input: object) => {
        const result = spawnSync('sh', args, {
          cwd,
          input: JSON.stringify(input),
          encoding: 'utf8',
          env: {
            ...process.env,
            ...bindings,
            PATH: `${cwd}:${process.env.PATH}`,
            loop,
            ledger: cwd,
            FIXTURE_ADMISSION_AT: new Date(epoch * 1000).toISOString()
          }
        });
        assert.equal(result.status, 0, result.stderr);
        return JSON.parse(result.stdout);
      };
      const decide = (input: object) =>
        execute(['-c', recipe(name, 'bounded-landing', cwd)], input);
      const landing = (mode: string, evidence: object) =>
        execute([loop, 'landing', mode], evidence);
      const submit = (evidence: object) =>
        execute(
          ['-c', recipe(name, 'bounded-landing', cwd), 'delivery', 'submit'],
          evidence
        );
      return { execute, decide, landing, submit };
    }

    if (name === 'deliver-issue') {
      test(`delivery drain (${layout}) keeps independent work and survives lost admission`, () => {
        withForge((cwd, mutations) => {
          const { execute, decide, landing, submit } = install(cwd);
          const queue = 'deliver-issue-queue';
          const path = join(cwd, queue);
          if (layout === 'shared')
            cpSync(join(ROOT, 'skills/work', queue), path, { recursive: true });
          else copyStandalone('work/' + queue, path);
          const checker = join(path, 'templates/check-dependencies.sh');
          const check = (...args: string[]) =>
            spawnSync('sh', [checker, path, ...args], {
              cwd,
              encoding: 'utf8'
            });
          const plan = check();
          assert.equal(plan.status, 0, plan.stderr);
          const lock = (skill: string, verb: string, owner: string) => {
            const dir = join(cwd, skill);
            return spawnSync(
              'sh',
              [join(dir, 'templates/worklock.sh'), verb, 'supervisor', owner],
              {
                cwd,
                env: {
                  ...process.env,
                  ...(layout === 'shared' ? bindRuntime(dir) : {})
                }
              }
            ).status;
          };
          const base = taskFixture();
          const [a, b] = base.members;
          const c = {
            ...a!,
            ...layer(33, 53, 3),
            verdict: { ...a!.verdict, sha: sha(3) },
            checks: a!.checks.map((check) => ({ ...check, sha: sha(3) })),
            integration: { ...a!.integration, head: sha(3) }
          };
          const members = [a!, b!, c].map((m) => ({
            ...m,
            needs: m.issue === 32 ? [31] : [],
            available: true,
            conflict: false
          }));
          const confirmed = landing('preview', {
            ...base,
            members: [c],
            requests: [53]
          }).scope;
          const snapshot = {
            ...base,
            members,
            requests: [51, 52, 53],
            destination: confirmed.destination,
            grant: {
              ...base.grant,
              issues: [31, 32, 33],
              destination: confirmed.destination
            },
            incidents: [],
            health: {
              required: ['build'],
              runs: [
                {
                  repoId: 19,
                  branch: 'dev',
                  event: 'push',
                  sha: base.tip,
                  name: 'build',
                  result: 'success',
                  url: 'run/build'
                }
              ]
            },
            journal: [] as object[]
          };
          const drain = (changes: object = {}) => {
            const input = { ...snapshot, ...changes };
            return execute(['-c', recipe(queue, 'refill', cwd)], {
              ...input,
              decision: decide(input)
            });
          };
          assert.throws(
            () => drain({ incidents: undefined }),
            /incident history/
          );
          const first = drain();
          assert.equal(first.next.issue, 31);
          assert.deepEqual(mutations(), []);
          // An unrelated push has no merged row in this task's journal.
          const external = drain({
            health: {
              required: ['build'],
              runs: [{ ...snapshot.health.runs[0], result: 'failure' }]
            }
          });
          assert.equal(external.next, null);
          assert.equal(external.incident.tip, base.tip);
          assert.deepEqual(external.incidents, [external.incident]);
          const restart = { incidents: external.incidents };
          const rerun = drain(restart);
          assert.equal(rerun.next, null);
          const successor = sha(8);
          const afterPush = {
            tip: successor,
            advancedFrom: base.tip,
            incidents: rerun.incidents,
            members: members.map((m) => ({
              ...m,
              integration: { ...m.integration, tip: successor }
            })),
            health: {
              required: ['build'],
              runs: [{ ...snapshot.health.runs[0], sha: successor }]
            }
          };
          assert.deepEqual(rerun.incidents, restart.incidents);
          assert.equal(drain(afterPush).next, null);
          const repair = {
            ...afterPush,
            health: {
              ...afterPush.health,
              recovered: { [base.tip]: successor }
            }
          };
          assert.equal(drain(repair).next.issue, 31);
          // A watcher relay can prompt another check, never discharge a delivery hold.
          if (layout === 'shared') {
            const send = index(cwd);
            const roles = ['review', 'deliver', 'recover-ci'];
            send('begin', {
              roles,
              project: 'project-a',
              routed: false,
              owner: 'main',
              now: 1
            });
            for (const role of roles) bind(send, role);
            const accepted = notice('review', 'deliver', 'accepted', {
              item: 'github:acme/shop#31',
              revision: a!.revision,
              pr: '51',
              head: a!.sha,
              target: 'dev'
            });
            assert.equal(route(send, accepted), 'deliver');
            assert.equal(route(send, accepted), 'hold');
            assert.equal(drain({ grant: null }).next, null);
            assert.equal(drain().next.issue, 31);
            const failure = {
              item: 'github:acme/shop:dev',
              revision: base.tip,
              target: 'dev',
              tip: base.tip,
              run: 'build/1'
            };
            const redNotice = notice(
              'deliver',
              'recover-ci',
              'incident',
              failure
            );
            assert.equal(route(send, redNotice), 'recover-ci');
            assert.equal(drain({ ...restart, grant: null }).next, null);
            assert.equal(
              drain({ ...restart, health: { ...snapshot.health, runs: [] } })
                .next,
              null
            );
            const recovery = {
              ...failure,
              revision: successor,
              tip: successor,
              run: 'build/2'
            };
            const fixedNotice = notice(
              'recover-ci',
              'deliver',
              'recovered',
              recovery
            );
            assert.equal(
              route(send, fixedNotice, { ...fixedNotice, tip: base.tip }),
              'hold'
            );
            assert.equal(route(send, fixedNotice), 'deliver');
            assert.equal(drain(afterPush).next, null);
            const [one, two] = repair.members;
            const candidate = (member: typeof one) =>
              notice('recover-ci', 'review', 'recovered', {
                ...recovery,
                item: 'github:acme/shop#' + member!.issue,
                revision: member!.revision,
                pr: String(member!.pr),
                head: member!.sha,
                candidate: 'tested-' + member!.sha,
                run: 'test/' + member!.pr
              });
            const aReady = candidate(one);
            const bReady = candidate(two);
            for (const change of [
              { candidate: 'stale' },
              { head: 'old' },
              { run: 'other' },
              { target: 'main' }
            ])
              assert.equal(
                route(send, aReady, { ...aReady, ...change }),
                'hold'
              );
            assert.equal(route(send, aReady), 'review');
            assert.equal(
              route(send, bReady, { ...bReady, run: 'failed' }),
              'hold'
            );
            const partial = {
              ...repair,
              members: repair.members.map((m) =>
                m.issue === 32 ? { ...m, needs: [], checks: [] } : m
              )
            };
            assert.equal(drain(partial).next.issue, 31);
            assert.equal(drain({ ...partial, grant: null }).next, null);
            const receipt = {
              issue: 31,
              pr: 51,
              sha: sha(1),
              startedAt: 110,
              outcome: 'queued'
            };
            const outstanding = drain({ ...partial, journal: [receipt] });
            assert.equal(outstanding.pending[0].outcome, 'queued');
            assert.ok(
              outstanding.blocked.some((m: { issue: number }) => m.issue === 32)
            );
            assert.equal(route(send, bReady), 'review');
            assert.equal(route(send, aReady), 'hold');
            assert.equal(
              drain({
                ...repair,
                members: repair.members.map((m) => ({ ...m, needs: [] })),
                journal: [receipt]
              }).next.issue,
              32
            );
            assert.deepEqual(mutations(), []);
          }
          assert.equal(lock(queue, 'acquire', 'drain'), 0);
          assert.equal(drain(restart).next, null);
          assert.equal(
            drain({
              ...restart,
              health: {
                ...snapshot.health,
                recovered: { [base.tip]: base.tip }
              }
            }).next,
            null
          );
          assert.equal(drain(afterPush).next, null);
          assert.equal(drain(repair).next.issue, 31);
          assert.deepEqual(mutations(), []);
          assert.equal(lock(name, 'acquire', 'direct'), 10);
          const queued = {
            issue: 31,
            pr: 51,
            sha: sha(1),
            outcome: 'queued',
            startedAt: epoch - 1
          };
          snapshot.journal.push(queued);
          const refill = drain();
          assert.equal(refill.next.issue, 33);
          assert.equal(refill.blocked[0].issue, 32);
          writeFileSync(join(cwd, 'lose-reply'), '');
          const command = {
            ...snapshot,
            confirmed,
            members: [members[2]],
            requests: [53],
            pr: 53,
            clear: true,
            attempts: [],
            now: epoch
          };
          assert.equal(submit(command).outcome, 'unknown');
          for (const now of [epoch + 1, epoch + 2]) {
            const saved = JSON.parse(
              readFileSync(join(cwd, '53-0/request'), 'utf8')
            );
            const receipt = JSON.parse(
              readFileSync(join(cwd, 'entry-53'), 'utf8')
            ).data.enqueuePullRequest.mergeQueueEntry;
            const observation = {
              pr: 53,
              sha: saved.members[0].sha,
              queue: protection.queue,
              startedAt: epoch,
              observedAt: now,
              ...(now === epoch + 2
                ? { active: true, admission: { id: receipt.id, at: epoch } }
                : {})
            };
            const prior = landing('reconcile', {
              confirmed: saved.confirmed,
              attempts: [observation],
              now
            }).records[0];
            const resumed = drain({
              members: members.map((m) =>
                m.issue === 33 ? { ...m, sha: sha(8) } : m
              ),
              journal: [queued, { ...prior, issue: 33 }]
            });
            assert.equal(resumed.pending[1].sha, sha(3));
            assert.equal(resumed.next, null);
            assert.deepEqual(
              resumed.pending.map((r: { outcome: string }) => r.outcome),
              ['queued', now === epoch + 1 ? 'unknown' : 'queued']
            );
          }
          assert.deepEqual(mutations(), ['53']);
          assert.deepEqual(
            readdirSync(cwd).filter((file) => file.startsWith('53-')),
            ['53-0']
          );
          const tip = sha(6);
          const landed = {
            ...queued,
            outcome: 'merged',
            merge: tip,
            ci: 'pending'
          };
          const waiting = {
            issue: 33,
            pr: 53,
            sha: sha(3),
            outcome: 'queued',
            startedAt: epoch
          };
          const next = {
            tip,
            advancedFrom: base.tip,
            journal: [landed, waiting],
            members: members.map((m) => ({
              ...m,
              integration: { ...m.integration, tip }
            }))
          };
          const run = (name: string, result = 'success', revision = tip) => ({
            repoId: 19,
            branch: 'dev',
            event: 'push',
            sha: revision,
            name,
            result,
            url: 'run/' + name
          });
          const health = {
            required: ['build', 'test'],
            runs: [run('build'), run('test')]
          };
          assert.equal(drain({ ...next, health }).next, null);
          const failed = { ...landed, ci: 'red', failures: ['run/build'] };
          const red = {
            ...next,
            journal: [failed, waiting],
            health: { ...health, runs: [run('build', 'failure')] }
          };
          const journalOnly = drain({ ...next, health, journal: red.journal });
          assert.equal(journalOnly.next, null);
          assert.deepEqual(journalOnly.incidents, [
            { tip, failures: ['run/build'], issues: [31, 32, 33] }
          ]);
          const incident = drain({ ...red, ...restart });
          assert.equal(incident.next, null);
          assert.equal(incident.merged[0].merge, tip);
          assert.deepEqual(incident.incident, {
            tip,
            failures: ['run/build'],
            issues: [31, 32, 33]
          });
          for (const runs of [
            [run('build')],
            [run('build', 'success', base.tip), run('test')],
            []
          ]) {
            assert.equal(
              drain({ ...red, health: { ...health, runs } }).next,
              null
            );
          }
          // A separate control where the merge passed on its first run.
          const green = {
            ...next,
            health,
            journal: [{ ...landed, ci: 'green' }, waiting]
          };
          assert.equal(drain({ ...green, members }).next, null);
          assert.equal(drain(green).next.issue, 32);
          const fixed = sha(5);
          const recovered = {
            ...red,
            tip: fixed,
            health: {
              ...health,
              runs: [
                run('build', 'success', fixed),
                run('test', 'success', fixed)
              ],
              recovered: { [tip]: fixed }
            },
            members: next.members.map((m) => ({
              ...m,
              integration: { ...m.integration, tip: fixed }
            }))
          };
          assert.equal(drain({ ...recovered, health }).next, null);
          assert.equal(drain(recovered).next.issue, 32);
          // Both failures must survive a restart even if the journal now reports green.
          const resumed = {
            ...recovered,
            journal: green.journal,
            incidents: incident.incidents
          };
          assert.equal(resumed.incidents.length, 2);
          assert.equal(drain(resumed).next, null);
          for (const proof of [
            { [base.tip]: fixed },
            { [base.tip]: successor, [tip]: fixed }
          ]) {
            assert.equal(
              drain({
                ...resumed,
                health: { ...recovered.health, recovered: proof }
              }).next,
              null
            );
          }
          const complete = {
            ...resumed,
            health: {
              ...recovered.health,
              recovered: { [base.tip]: fixed, [tip]: fixed }
            }
          };
          assert.equal(
            drain({ ...complete, members: next.members }).next,
            null
          );
          assert.equal(drain(complete).next.issue, 32);
          assert.deepEqual(mutations(), ['53']);
          const withheld = drain({
            ...green,
            members: next.members.map((m) => ({ ...m, held: m.issue === 32 }))
          });
          assert.deepEqual(
            withheld.skipped.map((r: { issue: number }) => r.issue),
            [32]
          );
          assert.equal(withheld.next, null);
          const preview = drain({ grant: null });
          assert.equal(preview.skipped.length, 3);
          assert.equal(preview.next, null);
          const outage = { ...base.protection, queue: null };
          const serial = {
            ...outage,
            queueRequired: false,
            queueConfigured: false,
            serialAllowed: true
          };
          const guarded = {
            ...green,
            protection: serial,
            grant: { ...snapshot.grant, protection: serial },
            members: next.members.map((m) => ({
              ...m,
              integration: { ...m.integration, guarded: true, commit: sha(7) }
            }))
          };
          assert.equal(drain(guarded).next, null);
          assert.equal(
            drain({ ...guarded, journal: [green.journal[0]] }).next.outcome,
            'serial'
          );
          const changeB = (delta: object) =>
            next.members.map((m) => (m.issue === 32 ? { ...m, ...delta } : m));
          for (const stop of [
            { authority: { ...base.authority, active: false } },
            { limitAvailable: false },
            { members: changeB({ sha: sha(8) }) },
            { members: changeB({ conflict: true }) },
            { members: changeB({ stack: undefined }) },
            { members: changeB({ available: false }) },
            { members: changeB({ needs: [32] }) },
            {
              protection: outage,
              grant: { ...snapshot.grant, protection: outage }
            }
          ]) {
            const stopped = drain({ ...green, ...stop });
            assert.equal(stopped.next, null);
            assert.equal(stopped.blocked[0].issue, 32);
          }
          assert.deepEqual(mutations(), ['53']);
          assert.equal(lock(queue, 'release', 'drain'), 0);
          rmSync(join(cwd, name, 'templates/landing.sh'));
          assert.notEqual(check('--recheck', plan.stdout.trimEnd()).status, 0);
        });
      });
    }

    test(`${name} (${layout}) retries a refused head once after fresh acceptance`, () => {
      withForge((cwd, mutations) => {
        const { landing, submit } = install(cwd);
        const snapshot = taskFixture();
        const first = snapshot.members[0]!;
        const input = { ...snapshot, members: [first], requests: [51] };
        const historical = landing('preview', input).scope;
        const attempt = {
          pr: 51,
          sha: first.sha,
          queue: protection.queue,
          startedAt: epoch - 20,
          observedAt: epoch - 10,
          active: false,
          refusal: 'A required check failed'
        };
        const prior = landing('reconcile', {
          confirmed: historical,
          attempts: [attempt],
          now: epoch
        }).records[0];
        assert.equal(prior.outcome, 'refused');

        const head = sha(3);
        writeFileSync(join(cwd, 'refs'), snapshot.tip + ' ' + head + '\n');
        const corrected = {
          ...first,
          sha: head,
          verdict: { ...first.verdict, id: 'new', sha: head, at: epoch - 1 },
          checks: first.checks.map((check) => ({ ...check, sha: head })),
          integration: { ...first.integration, head },
          retry: true
        };
        const current = { ...input, members: [corrected] };
        const confirmed = landing('preview', current).scope;
        const command = {
          ...current,
          confirmed,
          destination: confirmed.destination,
          grant: { ...snapshot.grant, destination: confirmed.destination },
          pr: 51,
          clear: true,
          retry: true,
          journal: [{ ...prior, issue: 31 }],
          attempts: [attempt],
          now: epoch
        };
        for (const invalid of [
          { retry: false },
          { confirmed: historical },
          { journal: [] },
          { journal: [{ ...prior, issue: 31, outcome: 'queued' }] },
          {
            journal: [{ ...prior, issue: 31, outcome: 'merged', merge: sha(4) }]
          },
          { attempts: [{ ...attempt, active: true }] },
          { journal: [{ ...prior, issue: 31, outcome: 'unknown' }] },
          { journal: [{ ...prior, issue: 31, sha: head }] },
          {
            journal: [{ ...prior, issue: 31, sha: head }],
            attempts: [{ ...attempt, sha: head, refusal: null }]
          }
        ])
          assert.equal(submit({ ...command, ...invalid }).action, 'manual');
        assert.deepEqual(mutations(), []);
        assert.deepEqual(
          readdirSync(cwd).filter((file) => file.startsWith('51-')),
          []
        );
        assert.equal(submit(command).outcome, 'queued');
        for (const now of [epoch + 1, epoch + 2])
          assert.equal(submit({ ...command, now }).outcome, 'unknown');
        assert.deepEqual(mutations(), ['51']);
        assert.deepEqual(
          readdirSync(cwd).filter((file) => file.startsWith('51-')),
          ['51-1']
        );
        const saved = JSON.parse(
          readFileSync(join(cwd, '51-1', 'request'), 'utf8')
        );
        assert.deepEqual(saved.confirmed, confirmed);
        assert.deepEqual(saved.journal, command.journal);
        assert.deepEqual(saved.attempts, command.attempts);
      });
    });

    test(`${name} (${layout}) makes one protected decision in isolation`, () => {
      withForge((cwd, mutations) => {
        const { execute, decide, landing, submit } = install(cwd);
        const snapshot = taskFixture();
        const first = snapshot.members[0]!;
        const input = { ...snapshot, members: [first], requests: [51] };
        assert.equal(
          decide({ ...input, grant: null }).action,
          'acceptance-only'
        );
        for (const invalid of [
          { authority: { ...snapshot.authority, active: false } },
          { members: [{ ...first, sha: sha(3) }] },
          { tip: sha(8), advancedFrom: snapshot.tip },
          { protection: { ...snapshot.protection, queue: null } }
        ])
          assert.equal(
            decide({ ...input, ...invalid }).records[0].outcome,
            'blocked'
          );
        assert.equal(decide(input).records[0].outcome, 'enqueue');
        assert.deepEqual(mutations(), []);
        const tip = sha(8);
        writeFileSync(join(cwd, 'refs'), tip + ' ' + first.sha + '\n');
        const refreshed = {
          ...input,
          tip,
          advancedFrom: snapshot.tip,
          candidate: { tip, protected: true },
          members: [{ ...first, integration: { ...first.integration, tip } }]
        };
        const confirmed = landing('preview', refreshed).scope;
        const proposed = {
          ...refreshed,
          confirmed,
          pr: 51,
          clear: true,
          attempts: [],
          now: epoch
        };
        writeFileSync(join(cwd, 'lose-reply'), '');
        const accepted = decide(refreshed).records[0];
        assert.equal(accepted.outcome, 'enqueue');
        const command = {
          ...proposed,
          destination: confirmed.destination,
          grant: { ...proposed.grant, destination: confirmed.destination }
        };
        for (const invalid of [
          { grant: null },
          { authority: { ...snapshot.authority, active: false } },
          { limitAvailable: false },
          { tip: snapshot.tip },
          { members: [{ ...first, sha: sha(3) }] },
          { protection: { ...snapshot.protection, queue: null } }
        ]) {
          assert.equal(submit({ ...command, ...invalid }).action, 'manual');
        }
        assert.deepEqual(mutations(), []);
        assert.equal(submit(command).outcome, 'unknown');
        const saved = JSON.parse(
          readFileSync(join(cwd, '51-0', 'request'), 'utf8')
        );
        assert.deepEqual(saved.confirmed, confirmed);
        const attempt = {
          pr: 51,
          sha: first.sha,
          startedAt: epoch,
          observedAt: epoch + 1,
          queue: 'MQ_dev'
        };
        const resume = (extra: object) =>
          landing('reconcile', {
            confirmed: saved.confirmed,
            attempts: [{ ...attempt, ...extra }],
            now: epoch + 1
          }).records[0];
        writeFileSync(join(cwd, 'refs'), tip + ' ' + sha(3) + '\n');
        for (const now of [epoch + 1, epoch + 2]) {
          assert.equal(submit({ ...command, now }).outcome, 'unknown');
          const prior = { issue: 31, ...resume({}) };
          assert.equal(
            decide({ ...refreshed, journal: [prior] }).records[0].outcome,
            'blocked'
          );
        }
        const receipt = JSON.parse(readFileSync(join(cwd, 'entry-51'), 'utf8'))
          .data.enqueuePullRequest.mergeQueueEntry;
        const queued = resume({
          active: true,
          admission: { id: receipt.id, at: epoch }
        });
        assert.equal(queued.outcome, 'queued');
        assert.equal(queued.merge, undefined);
        assert.equal(
          decide({ ...refreshed, journal: [{ ...queued, issue: 31 }] })
            .records[0].outcome,
          'queued'
        );
        const merge = sha(4);
        const record = resume({
          active: false,
          merge: { oid: merge, at: epoch + 1 }
        });
        const merged = { target, pr: 51, head: first.sha, merge };
        const run = {
          name: 'push gate',
          repoId: target.repoId,
          event: 'push',
          branch: 'dev',
          sha: merge,
          result: 'success',
          url: 'https://example.test/run/1'
        };
        const observe = (runs: object[], proof: object = merged) =>
          execute(['-c', recipe(name, 'delivery-result', cwd)], {
            confirmed: saved.confirmed,
            record,
            merged: proof,
            required: ['push gate'],
            runs
          });
        for (const proof of [
          { ...merged, target: { ...target, trunk: 'main' } },
          { ...merged, head: sha(3) },
          { ...merged, merge: sha(3) }
        ])
          assert.equal(observe([run], proof).outcome, 'unknown');
        for (const runs of [
          [],
          [{ ...run, sha: sha(2) }],
          [{ ...run, repoId: 20 }],
          [{ ...run, result: 'pending' }],
          [{ ...run, event: 'pull_request' }]
        ]) {
          const pending = observe(runs);
          assert.equal(pending.merge, merge);
          assert.equal(pending.ci, 'pending');
          assert.ok(pending.until.includes(merge));
        }
        const red = observe([{ ...run, result: 'failure' }]);
        assert.equal(red.merge, merge);
        assert.equal(red.ci, 'red');
        assert.equal(red.stop, true);
        assert.deepEqual(red.failures, [run.url]);
        assert.deepEqual(observe([run]), {
          outcome: 'merged',
          merge,
          ci: 'green'
        });
        assert.deepEqual(
          readdirSync(cwd).filter((file) => file.startsWith('51-')),
          ['51-0']
        );
        assert.deepEqual(mutations(), ['51']);
      });
    });
  }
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

test('a committed write hold after confirmation stops the enqueue before mutation', () => {
  const snapshot = fixture();
  withForge((cwd, mutations) => {
    const confirmed = run('preview', snapshot, cwd).scope;
    writeFileSync(join(cwd, '.tituskirch-skills.json'), '{"attended":false}');
    git(cwd, 'add', '.tituskirch-skills.json');
    git(
      cwd,
      '-c',
      'user.name=t',
      '-c',
      'user.email=t@example.invalid',
      'commit',
      '-qm',
      'hold'
    );
    const result = spawnSync(
      'sh',
      [join(ROOT, 'scripts/work-loop.sh'), 'landing', 'submit'],
      {
        cwd,
        encoding: 'utf8',
        input: JSON.stringify({
          ...snapshot,
          confirmed,
          pr: 51,
          attempts: [],
          clear: true,
          now: epoch
        }),
        env: { ...process.env, PATH: `${cwd}:${process.env.PATH}` }
      }
    );
    assert.equal(result.status, 14, result.stderr);
    assert.match(result.stderr, /attended/);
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

type ReviewRound = {
  head: string;
  handoff: number;
  start: number;
  verdict: number;
  finding?: string;
};

const supervisor = join(ROOT, 'skills/work/supervise-repo');

function deliveryReplay(mergeAuthorized: boolean, mixed: boolean) {
  return withForge((cwd, mutations) => {
    const runRecipe = (script: string, vars: Record<string, string>) => {
      const result = spawnSync('sh', ['-c', script], {
        cwd,
        encoding: 'utf8',
        env: {
          ...process.env,
          ...checkoutRuntime(supervisor),
          XDG_CONFIG_HOME: join(cwd, 'empty-config'),
          skill: supervisor,
          ...vars
        }
      });
      assert.equal(result.status, 0, result.stderr);
      return JSON.parse(result.stdout);
    };
    const now = Math.floor(Date.now() / 1000);
    const signal = { available: 3, observedAt: now, expiresAt: now + 600 };
    const needs = { cpu: 1, memory: 1, disk: 1, provider: 1 };
    const budget = {
      reconciled: true,
      deadline: now + 600,
      telemetry: { cpu: signal, memory: signal, disk: signal, provider: signal }
    };
    const task = (...args: string[]) => {
      if (args[0] === 'finish')
        args.push(
          'complete',
          JSON.stringify([
            { id: args[1], state: 'ended', proof: 'witnessed exit' }
          ])
        );
      const result = spawnSync(
        'sh',
        [
          join(ROOT, 'scripts/work-loop.sh'),
          'task',
          args[0]!,
          'demo',
          ...args.slice(1)
        ],
        {
          cwd,
          encoding: 'utf8',
          env: {
            ...process.env,
            XDG_CONFIG_HOME: join(cwd, 'empty-config'),
            XDG_STATE_HOME: join(cwd, '.git', 'state')
          }
        }
      );
      assert.equal(result.status, 0, result.stderr);
      return JSON.parse(result.stdout);
    };
    const ref = (issue: number) => `github:acme/shop#${issue}`;
    const admit = (
      id: string,
      stage: string,
      issue: number,
      revision: string
    ) =>
      task(
        'admit',
        id,
        stage,
        ref(issue),
        revision,
        'demo-drain',
        '[]',
        JSON.stringify({ ...budget, workers: [id], needs })
      );
    const complete = (
      id: string,
      stage: string,
      issue: number,
      revision: string
    ) => {
      assert.equal(admit(id, stage, issue, revision).state, 'admitted');
      task('finish', id);
    };

    git(cwd, 'symbolic-ref', 'HEAD', 'refs/heads/dev');
    git(cwd, 'config', 'user.name', 'Delivery fixture');
    git(cwd, 'config', 'user.email', 'fixture@example.invalid');
    git(cwd, 'config', 'commit.gpgsign', 'false');
    writeFileSync(join(cwd, 'guide.txt'), 'Retain the heading.\n');
    git(cwd, 'add', 'guide.txt');
    git(cwd, 'commit', '-qm', 'Fixture dev');
    const tip = git(cwd, 'rev-parse', 'dev');
    git(cwd, 'switch', '-qc', 'ai/31-change');
    writeFileSync(
      join(cwd, 'guide.txt'),
      'Retain the heading.\nUse the active filter.\n'
    );
    git(cwd, 'commit', '-qam', 'Document the active filter');
    const firstHead = git(cwd, 'rev-parse', 'HEAD');
    git(cwd, 'switch', '-q', 'dev');
    writeFileSync(join(cwd, 'refs'), `${tip} ${firstHead}\n`);

    const issues = mixed ? [31, 32, 33, 34] : [31];
    const snapshot = taskFixture();
    const grant = { ...snapshot.grant, issues, tip };
    const rounds = new Map<number, ReviewRound[]>();
    const approvals = new Map([
      [31, 0],
      [32, 0]
    ]);
    const questions = new Set<string>();
    const decisions = new Map<string, number>();
    const checkedHeads = new Map<number, string>();
    const started: number[] = [];
    const landed = new Set<number>();
    const decisionKey = 'export heading';
    const scheduled = (
      candidates: {
        issue: number;
        stage: string;
        wait?: { reason: string; until: string };
      }[],
      recovery: { ref: string; state: string }[] = []
    ) =>
      runRecipe(recipe('supervise-repo', 'coordinate-next'), {
        admission: JSON.stringify({
          candidates: candidates.map(({ issue, ...entry }) => ({
            ref: ref(issue),
            needs,
            ...entry
          })),
          attempts: recovery.map((r) => ({ ...r, needs })),
          now,
          ...budget,
          stopped: null,
          scope: issues.map(ref),
          cap: 12
        })
      });
    const children = () =>
      [33, 34].map((issue) => ({
        issue,
        stage: 'implement',
        wait: !decisions.has(decisionKey)
          ? { reason: 'shared choice', until: 'maintainer decision' }
          : issue === 34 && !landed.has(31)
            ? { reason: 'prerequisite #31', until: 'confirmed dev merge' }
            : undefined
      }));
    const askForSharedDecision = () => {
      for (const candidate of children()) {
        if (candidate.wait?.reason === 'shared choice')
          questions.add(decisionKey);
      }
    };
    const readChecks = (issue: number, tick: number, head: string) => ({
      tick,
      head,
      checks: snapshot.protection.required
        .filter((name) => issue !== 33 || tick < 22 || name !== 'CodeQL')
        .map((name) => ({ name, result: 'success', sha: head }))
    });
    const checkEvidence: {
      review?: ReturnType<typeof readChecks>;
      delivery?: ReturnType<typeof readChecks>;
    } = {};
    const review = (issue: number, round: ReviewRound) => {
      const findings = round.finding
        ? [
            {
              kind: 'requirement',
              severity: 'high',
              blocking: true,
              id: round.finding
            }
          ]
        : [];
      const record = JSON.stringify({ version: 1, findings });
      const verdict = round.finding ? 'changes requested' : 'accepted';
      const body = [
        `AI review — ${verdict} (head ${round.head})`,
        '',
        '### Findings record',
        '',
        '```json',
        record,
        '```'
      ].join('\n');
      const read = runRecipe(recipe('report-loop', 'verdict-findings'), {
        body
      });
      assert.equal(read.record, 'used');
      assert.deepEqual(
        read.findings.map(({ id }: { id: string }) => id),
        round.finding ? [round.finding] : []
      );
      rounds.set(issue, [...(rounds.get(issue) ?? []), round]);
      if (read.findings.length === 0) {
        const observed = readChecks(issue, round.verdict, round.head);
        assert.deepEqual(
          observed.checks,
          snapshot.protection.required.map((name) => ({
            name,
            result: 'success',
            sha: round.head
          }))
        );
        if (issue === 33) checkEvidence.review = observed;
        checkedHeads.set(issue, round.head);
      }
    };

    const members = (tick: number, liveTip: string) =>
      issues.flatMap((issue) => {
        const head = checkedHeads.get(issue);
        if (head === undefined) return [];
        const reviewed = rounds.get(issue)!.at(-1)!;
        const member = snapshot.members[0]!;
        const observed = readChecks(issue, tick, head);
        if (issue === 33) checkEvidence.delivery = observed;
        return [
          {
            ...member,
            ...layer(issue, issue + 20, issue - 30),
            sha: head,
            verdict: {
              ...member.verdict,
              id: `review-${issue}-${reviewed.verdict}`,
              sha: head,
              at: epoch + reviewed.verdict
            },
            checks: observed.checks,
            integration: { ...member.integration, tip: liveTip, head }
          }
        ];
      });
    type Attempt = {
      issue: number;
      pr: number;
      sha: string;
      queue: string;
      startedAt: number;
      observedAt: number;
      active?: boolean;
      admission?: { id: string; at: number };
      merge?: { oid: string; at: number };
    };
    const attempts: Attempt[] = [];
    const confirmedScopes = new Map<number, ReturnType<typeof run>>();
    const reconcile = (attempt: Attempt, tick: number) =>
      run(
        'reconcile',
        {
          confirmed: confirmedScopes.get(attempt.issue),
          attempts: [attempt],
          now: epoch + tick
        },
        cwd
      ).records[0];
    const decide = (tick: number) => {
      const liveTip = git(cwd, 'rev-parse', 'dev');
      git(cwd, 'merge-base', '--is-ancestor', tip, liveTip);
      const journal = attempts.map((attempt) => ({
        ...reconcile(attempt, tick),
        issue: attempt.issue
      }));
      const eligible = mergeAuthorized ? members(tick, liveTip) : [];
      const decision = run(
        'task',
        {
          ...snapshot,
          tip: liveTip,
          advancedFrom: liveTip === tip ? null : tip,
          members: eligible,
          journal,
          grant: mergeAuthorized ? grant : null
        },
        cwd
      );
      for (const { issue, pr, sha, active, merge } of attempts) {
        const expected = merge
          ? { outcome: 'merged', merge: merge.oid }
          : active
            ? { outcome: 'queued' }
            : { outcome: 'blocked', reason: 'reconcile prior submission' };
        assert.deepEqual(
          decision.records.find(
            (row: { issue: number }) => row.issue === issue
          ),
          { issue, pr, sha, ...expected },
          `bounded decision for prior attempt #${issue} at tick ${tick}`
        );
      }
      return { decision, journal, eligible };
    };
    const submit = (issue: number, tick: number) => {
      const { decision, eligible } = decide(tick);
      if (!mergeAuthorized) {
        assert.deepEqual(decision, { action: 'acceptance-only', records: [] });
        return;
      }
      assert.equal(
        decision.records.find((row: { issue: number }) => row.issue === issue)
          .outcome,
        'enqueue'
      );
      const member = eligible.find((row) => row.issue === issue)!;
      const input = {
        ...snapshot,
        tip,
        protection: snapshot.protection,
        members: [member],
        requests: [member.pr],
        candidate: { tip, protected: true }
      };
      const confirmed = run('preview', input, cwd);
      assert.equal(confirmed.action, 'confirm', confirmed.reason);
      const now = epoch + tick;
      const result = run(
        'submit',
        {
          ...input,
          confirmed: confirmed.scope,
          pr: member.pr,
          attempts: [],
          clear: true,
          now
        },
        cwd,
        now + 1
      );
      assert.equal(result.outcome, 'queued', result.reason);
      confirmedScopes.set(issue, confirmed.scope);
      // A receipt that was lost before recording is still a started attempt.
      attempts.push({
        issue,
        pr: member.pr,
        sha: member.sha,
        queue: result.queue,
        startedAt: result.startedAt,
        observedAt: now
      });
    };
    const recoverAdmission = (issue: number, tick: number) => {
      const attempt = attempts.find((row) => row.issue === issue)!;
      attempt.observedAt = epoch + tick;
      const { journal } = decide(tick);
      assert.equal(
        journal.find((row) => row.issue === issue)?.outcome,
        'unknown'
      );
      const observed = JSON.parse(
        readFileSync(join(cwd, `entry-${attempt.pr}`), 'utf8')
      );
      const entry = observed.data.enqueuePullRequest.mergeQueueEntry;
      assert.equal(entry.headCommit.oid, attempt.sha);
      assert.equal(entry.mergeQueue.id, attempt.queue);
      attempt.admission = {
        id: entry.id,
        at: Date.parse(entry.enqueuedAt) / 1000
      };
      attempt.active = true;
      assert.equal(reconcile(attempt, tick).outcome, 'queued');
    };

    task('begin', '12');
    complete('fix-31', 'implement', 31, 'approved');
    started.push(31);
    if (mixed) {
      askForSharedDecision();
      const next = scheduled([
        { issue: 32, stage: 'implement' },
        ...children(),
        { issue: 35, stage: 'implement' }
      ]);
      assert.equal(next.start, ref(32));
      assert.deepEqual(
        next.waiting.map(({ ref }: { ref: string }) => ref),
        [ref(33), ref(34), ref(35)]
      );
      assert.equal(next.waiting[2].reason, 'outside this drain');
      complete('fix-32', 'implement', 32, 'approved');
      started.push(32);
    }

    complete('review-31', 'review', 31, firstHead);
    review(31, { head: firstHead, handoff: 4, start: 6, verdict: 10 });
    if (mixed) {
      decisions.set(decisionKey, 10);
      approvals.set(33, 10);
      approvals.set(34, 10);
      const oldHead = sha(8);
      complete('review-32a', 'review', 32, oldHead);
      review(32, {
        head: oldHead,
        handoff: 5,
        start: 7,
        verdict: 11,
        finding: 'export/heading'
      });
    }
    submit(31, 12);
    if (mixed) {
      complete('correct-32', 'implement', 32, 'changes-requested');
      assert.equal(scheduled(children()).start, ref(33));
      assert.equal(
        admit('fix-33', 'implement', 33, 'approved').state,
        'admitted'
      );
      started.push(33);
      assert.equal(admit('review-32b', 'review', 32, sha(2)).state, 'admitted');
      const resumed = task('continue');
      assert.deepEqual(
        resumed.outstanding.map(({ id }: { id: string }) => id).sort(),
        ['fix-33', 'review-32b']
      );
      const duplicate = admit('duplicate-33', 'implement', 33, 'approved');
      assert.equal(duplicate.state, 'outstanding');
      assert.equal(duplicate.used, resumed.used);
      assert.equal(
        scheduled(children(), [
          { ref: ref(33), state: 'starting' },
          { ref: ref(32), state: 'live' }
        ]).start,
        null
      );
      assert.equal(decisions.get(decisionKey), 10);
      askForSharedDecision();
      task('finish', 'fix-33'); // Read-back completed the original handoff.
      assert.equal(
        admit('duplicate-32', 'review', 32, sha(2)).state,
        'outstanding'
      );
      if (mergeAuthorized) recoverAdmission(31, 16);
      complete('review-33', 'review', 33, sha(3));
      review(33, { head: sha(3), handoff: 14, start: 16, verdict: 20 });
      task('finish', 'review-32b');
      review(32, { head: sha(2), handoff: 15, start: 17, verdict: 21 });
      assert.notEqual(rounds.get(32)![0]!.head, checkedHeads.get(32));
      submit(32, 22);
      assert.match(
        scheduled([children()[1]!]).waiting[0].reason,
        /prerequisite/
      );
    }

    let mergeCommit: string | null = null;
    const pendingHandoffs = new Map<number, number>();
    if (mergeAuthorized) {
      if (!mixed) recoverAdmission(31, 16);
      if (mixed) recoverAdmission(32, 24);
      git(
        cwd,
        'merge',
        '--no-ff',
        '-qm',
        'Land fixture pull request 51',
        firstHead
      );
      mergeCommit = git(cwd, 'rev-parse', 'refs/heads/dev');
      git(cwd, 'merge-base', '--is-ancestor', firstHead, mergeCommit);
      const first = attempts[0]!;
      first.observedAt = epoch + 30;
      first.active = false;
      first.merge = { oid: mergeCommit, at: epoch + 30 };
      assert.equal(reconcile(first, 30).merge, mergeCommit);
      landed.add(31);
      if (mixed) {
        assert.equal(scheduled([children()[1]!]).start, ref(34));
        complete('fix-34', 'implement', 34, 'approved');
        started.push(34);
        pendingHandoffs.set(34, 34);
      }
    }
    const end = mixed ? 36 : 30;
    const { decision: outcome, journal: delivery } = decide(end);
    if (mergeAuthorized) {
      assert.deepEqual(
        outcome.records
          .slice(0, mixed ? 3 : 1)
          .map(({ outcome }: { outcome: string }) => outcome),
        mixed ? ['merged', 'queued', 'blocked'] : ['merged']
      );
      if (mixed)
        assert.match(
          outcome.records[2].reason,
          /missing, stale or failed required checks/
        );
    } else {
      assert.deepEqual(outcome, { action: 'acceptance-only', records: [] });
      assert.equal(git(cwd, 'rev-parse', 'dev'), tip);
    }
    assert.deepEqual(
      mutations(),
      mergeAuthorized ? (mixed ? ['51', '52'] : ['51']) : []
    );
    assert.equal(git(cwd, 'branch', '--list', 'main'), '');
    assert.equal(git(cwd, 'tag', '--list'), '');
    assert.deepEqual(task('continue').outstanding, []);

    const summary = issues.map((issue) => {
      const approved = approvals.get(issue)!;
      const reviewed = rounds.get(issue) ?? [];
      const accepted = checkedHeads.has(issue)
        ? reviewed.at(-1)!.verdict
        : null;
      const record = delivery.find((row) => row.issue === issue);
      const pendingHandoff = pendingHandoffs.get(issue);
      return {
        issue,
        approvalToAcceptance: accepted === null ? null : accepted - approved,
        handoffWaits: reviewed.map((round) => round.start - round.handoff),
        reviewTimes: reviewed.map((round) => round.verdict - round.start),
        corrections: reviewed.filter((round) => round.finding).length,
        approvalToDev:
          record?.outcome === 'merged'
            ? record.terminalAt - epoch - approved
            : null,
        acceptanceToSubmission: record
          ? record.startedAt - record.acceptedAt
          : null,
        queueWait: record
          ? { ticks: record.queueSeconds, open: record.outcome === 'queued' }
          : null,
        prerequisiteWait:
          issue === 34
            ? {
                ticks: (landed.has(31) ? 30 : end) - approved,
                open: !landed.has(31)
              }
            : null,
        openHandoffWait:
          pendingHandoff === undefined ? null : end - pendingHandoff
      };
    });
    return {
      summary,
      acceptedHeads: Object.fromEntries(checkedHeads),
      checkEvidence,
      questions: questions.size,
      mergeCommit,
      started
    };
  });
}

test('replays the same small fix through acceptance or a verified fixture dev merge', (t) => {
  const acceptance = deliveryReplay(false, false);
  const delivery = deliveryReplay(true, false);
  assert.deepEqual(acceptance.acceptedHeads, delivery.acceptedHeads);
  assert.deepEqual(acceptance.summary, [
    {
      issue: 31,
      approvalToAcceptance: 10,
      handoffWaits: [2],
      reviewTimes: [4],
      corrections: 0,
      approvalToDev: null,
      acceptanceToSubmission: null,
      queueWait: null,
      prerequisiteWait: null,
      openHandoffWait: null
    }
  ]);
  assert.deepEqual(delivery.summary, [
    {
      ...acceptance.summary[0],
      approvalToDev: 30,
      acceptanceToSubmission: 2,
      queueWait: { ticks: 17, open: false }
    }
  ]);
  t.diagnostic(JSON.stringify({ acceptance, delivery }));
});

test('replays a mixed batch with independent work, restart and protected delivery', (t) => {
  const acceptance = deliveryReplay(false, true);
  const delivery = deliveryReplay(true, true);
  assert.deepEqual(acceptance.acceptedHeads, delivery.acceptedHeads);
  assert.deepEqual(acceptance.checkEvidence, {
    review: {
      tick: 20,
      head: sha(3),
      checks: ['CI / Gate', 'CodeQL'].map((name) => ({
        name,
        result: 'success',
        sha: sha(3)
      }))
    }
  });
  assert.deepEqual(delivery.checkEvidence, {
    ...acceptance.checkEvidence,
    delivery: {
      tick: 36,
      head: sha(3),
      checks: [{ name: 'CI / Gate', result: 'success', sha: sha(3) }]
    }
  });
  assert.deepEqual(acceptance.started, [31, 32, 33]);
  assert.deepEqual(delivery.started, [31, 32, 33, 34]);
  const reviewEvidence = ({
    issue,
    approvalToAcceptance,
    handoffWaits,
    reviewTimes,
    corrections
  }: (typeof delivery.summary)[number]) => ({
    issue,
    approvalToAcceptance,
    handoffWaits,
    reviewTimes,
    corrections
  });
  assert.deepEqual(
    acceptance.summary.map(reviewEvidence),
    delivery.summary.map(reviewEvidence)
  );
  assert.deepEqual(delivery.summary.map(reviewEvidence), [
    {
      issue: 31,
      approvalToAcceptance: 10,
      handoffWaits: [2],
      reviewTimes: [4],
      corrections: 0
    },
    {
      issue: 32,
      approvalToAcceptance: 21,
      handoffWaits: [2, 2],
      reviewTimes: [4, 4],
      corrections: 1
    },
    {
      issue: 33,
      approvalToAcceptance: 10,
      handoffWaits: [2],
      reviewTimes: [4],
      corrections: 0
    },
    {
      issue: 34,
      approvalToAcceptance: null,
      handoffWaits: [],
      reviewTimes: [],
      corrections: 0
    }
  ]);
  assert.equal(acceptance.questions, 1);
  assert.equal(delivery.questions, 1);
  assert.deepEqual(delivery.summary[1]?.queueWait, { ticks: 13, open: true });
  assert.deepEqual(acceptance.summary[3]?.prerequisiteWait, {
    ticks: 26,
    open: true
  });
  assert.deepEqual(delivery.summary[3]?.prerequisiteWait, {
    ticks: 20,
    open: false
  });
  assert.equal(delivery.summary[3]?.openHandoffWait, 2);
  t.diagnostic(JSON.stringify({ acceptance, delivery }));
});
