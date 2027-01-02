// The recipes `supervise-repo` prints, run as printed: the push of the upkeep commits behind a
// shared branch's gate lock, and what decides whether an accepted issue is closed. Both act
// outside the machine, so what is pinned here is mostly when they do not.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import {
  checkoutRuntime,
  copyStandalone,
  forgeIdentity,
  ROOT
} from './helpers.ts';

const SKILL = join(ROOT, 'skills/work/supervise-repo');
const LOCK = join(ROOT, 'scripts/worklock.sh');

const recipe = (name: string) => {
  const text = readFileSync(join(SKILL, 'REFERENCE.md'), 'utf8');
  const from = text.indexOf(`# ${name}:begin`);
  const to = text.indexOf(`# ${name}:end`);
  assert.ok(from !== -1 && to > from, `the ${name} recipe lost its markers`);
  return text.slice(from, to);
};

const dirs: string[] = [];
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

/** A checkout of `dev` with a bare remote holding the same commit. */
function checkout(prefix = 'supervise-repo-', standalone = false) {
  const root = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(root);
  const skill = standalone ? join(root, 'implement-issue-queue') : SKILL;
  if (standalone) copyStandalone('work/implement-issue-queue', skill);
  const dir = join(root, 'work');
  const bin = join(root, 'bin');
  mkdirSync(dir);
  mkdirSync(bin);
  const env = {
    PATH: `${bin}:${process.env.PATH ?? ''}`,
    HOME: root,
    XDG_CONFIG_HOME: join(root, 'none')
  };
  const at = (cwd: string, ...args: string[]) => {
    const r = spawnSync('git', args, { cwd, encoding: 'utf8', env });
    assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const git = (...args: string[]) => at(dir, ...args);
  const identify = (cwd: string) => {
    at(cwd, 'config', 'user.name', 't');
    at(cwd, 'config', 'user.email', 't@example.invalid');
    at(cwd, 'config', 'commit.gpgsign', 'false');
  };
  at(root, 'init', '-q', '--bare', '-b', 'dev', 'origin.git');
  git('init', '-q', '-b', 'dev');
  identify(dir);
  git('remote', 'add', 'origin', join(root, 'origin.git'));

  /** Commit one file and return the full SHA. */
  const commit = (file: string, cwd = dir) => {
    mkdirSync(dirname(join(cwd, file)), { recursive: true });
    writeFileSync(join(cwd, file), `${file}\n`);
    at(cwd, 'add', '-A');
    at(cwd, 'commit', '-q', '-m', `chore: ${file}`);
    return at(cwd, 'rev-parse', 'HEAD');
  };
  commit('README.md');
  git('push', '-q', '-u', 'origin', 'dev');

  /** Another clone lands a commit on the remote's dev. */
  const landElsewhere = () => {
    at(root, 'clone', '-q', 'origin.git', 'other');
    const other = join(root, 'other');
    identify(other);
    const sha = commit('other.md', other);
    at(other, 'push', '-q', 'origin', 'dev');
    return sha;
  };
  const lock = (...args: string[]) =>
    spawnSync('sh', [LOCK, ...args], { cwd: dir, encoding: 'utf8', env });
  /** Put a stand-in for `name` in front of the real command. */
  const stub = (name: string, script: string) => {
    writeFileSync(join(bin, name), `#!/bin/sh\n${script}\n`);
    chmodSync(join(bin, name), 0o755);
  };
  const run = (script: string, vars: Record<string, string> = {}) => {
    const r = spawnSync('sh', ['-c', script], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...env, ...checkoutRuntime(skill), skill, ...vars }
    });
    return { status: r.status, out: r.stdout.trim(), err: r.stderr.trim() };
  };
  const remote = () => at(join(root, 'origin.git'), 'rev-parse', 'dev');
  const task = (...args: string[]) => {
    const r = spawnSync(
      'sh',
      [join(skill, 'templates/work-loop.sh'), 'task', ...args],
      {
        cwd: dir,
        encoding: 'utf8',
        env: { ...env, ...checkoutRuntime(skill) }
      }
    );
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  return { dir, git, commit, landElsewhere, lock, stub, run, remote, task };
}

describe('requested exploration', () => {
  function trigger() {
    const c = checkout();
    const registry = join(dirname(c.dir), 'installed');
    const skill = join(registry, 'supervise-repo');
    const provider = join(registry, 'explore-behavior');
    copyStandalone('work/supervise-repo', skill);
    copyStandalone('repo/explore-behavior', provider);
    const env = { skill, TITUSKIRCH_RUNTIME_SCOPES: '' };
    const binding = c.run(
      'sh "$skill/templates/check-dependencies.sh" "$skill" --optional explore-behavior',
      env
    );
    assert.equal(binding.status, 0, binding.err);
    const request = {
      owner: 'one',
      build: join(c.dir, 'README.md'),
      limits: { actions: 2, seconds: 10 },
      scope: {
        property: 'stable text',
        start: 'empty',
        actions: ['read'],
        probe: 'v1'
      }
    };
    const plan = c.run(
      'echo "$input" | python3 -I "$skill/templates/explore.py" plan',
      { ...env, input: JSON.stringify(request) }
    );
    assert.equal(plan.status, 0, plan.err);
    assert.equal(c.lock('acquire', 'supervisor', 'one').status, 0);
    const admit = (requested: string, entry_mode = 'direct') =>
      c.run(recipe('explore-admit'), {
        ...env,
        entry_mode,
        requested,
        probeBinding: binding.out,
        input: JSON.stringify({ ...request, key: JSON.parse(plan.out).key })
      });
    return {
      admit,
      provider,
      store: join(c.dir, '.git/tituskirch-skills/work/explore')
    };
  }

  it('starts nothing with a disabled trigger even for an admissible plan', () => {
    const { admit, store } = trigger();
    const skipped = { status: 0, out: '', err: '' };
    assert.deepEqual(admit('no'), skipped);
    assert.deepEqual(admit('yes', 'workspace'), skipped);
    assert.ok(!existsSync(store));
    const enabled = admit('yes');
    assert.equal(enabled.status, 0, enabled.err);
    assert.equal(JSON.parse(enabled.out).outcome, 'start');
  });

  it('withholds admission when the bound exploration provider disappears', () => {
    const { admit, provider, store } = trigger();
    rmSync(provider, { recursive: true });
    assert.deepEqual(admit('no'), { status: 0, out: '', err: '' });
    const missing = admit('yes');
    assert.notEqual(missing.status, 0);
    assert.match(missing.err, /explore-behavior.*missing/);
    assert.equal(missing.out, '');
    assert.ok(!existsSync(store));
  });
});

describe('reviewing a handoff after quiet', () => {
  const issue = 'github:octo/skills#42';
  const head = 'a'.repeat(40);
  const next = 'b'.repeat(40);
  const probe = (
    c: ReturnType<typeof checkout>,
    revision = head,
    evidence: Record<string, string> = {}
  ) =>
    c.run(recipe('review-handoff'), {
      task: 't',
      implementationAdmission: 'i',
      handoffTask: 't',
      issue,
      head: revision,
      ref: '42',
      taskActive: 'yes',
      reviewInScope: 'yes',
      lifecycle: 'awaitingReview',
      held: 'no',
      publishedHead: revision,
      verdictCoversHandoff: 'no',
      ...evidence
    });
  const state = (c: ReturnType<typeof checkout>, revision = head) => {
    const r = probe(c, revision);
    assert.equal(r.status, 0, r.err);
    return JSON.parse(r.out);
  };
  const reservation = (id: string, retry?: object) =>
    JSON.stringify({
      workers: [`worker-${id}`],
      reconciled: true,
      deadline: Math.floor(Date.now() / 1000) + 60,
      retry
    });
  const settle = (
    c: ReturnType<typeof checkout>,
    id: string,
    outcome = 'accepted'
  ) =>
    c.task(
      'finish',
      't',
      id,
      outcome,
      JSON.stringify([
        {
          id: `worker-${id}`,
          state: outcome === 'noStart' ? 'noStart' : 'ended',
          proof:
            outcome === 'noStart'
              ? 'client failed before launch'
              : 'observed exit'
        }
      ])
    );
  const dispatch = (
    c: ReturnType<typeof checkout>,
    id: string,
    revision = head,
    drain = 'review-drain',
    retry?: object
  ) =>
    c.task(
      'admit',
      't',
      id,
      'review',
      issue,
      revision,
      drain,
      '[]',
      reservation(id, retry)
    );
  const implement = (c: ReturnType<typeof checkout>) => {
    c.task(
      'drain',
      't',
      'implement',
      'implement-drain',
      JSON.stringify([issue])
    );
    assert.equal(
      c.task(
        'admit',
        't',
        'i',
        'implement',
        issue,
        'brief',
        'implement-drain',
        '[]',
        reservation('i')
      ).state,
      'admitted'
    );
    settle(c, 'i', 'awaitingReview');
  };

  for (const point of [
    'before quiet',
    'after quiet',
    'resume without a notification'
  ]) {
    it(`admits one review ${point}`, (t) => {
      const c = checkout();
      c.task('begin', 't', '2');
      if (point !== 'before quiet')
        assert.equal(probe(c, head, { lifecycle: 'implementing' }).status, 3);
      implement(c);
      const handedOff = Date.now();
      if (point.startsWith('resume')) c.task('continue', 't');
      const firstCheck = Date.now();
      assert.equal(state(c).state, 'eligible');
      assert.equal(dispatch(c, 'r').state, 'admitted');
      const start = c.run('exec date +%s%3N');
      assert.equal(start.status, 0, start.err);
      const started = Number(start.out);
      assert.ok(started >= firstCheck);
      t.diagnostic(JSON.stringify({ handedOff, firstCheck, started }));
      assert.equal(dispatch(c, 'duplicate').state, 'outstanding');
      settle(c, 'r');
      assert.equal(probe(c, head, { verdictCoversHandoff: 'yes' }).status, 3);
      assert.equal(state(c).used, 2);
      assert.equal(state(c, next).state, 'exhausted');
    });
  }

  it('matches finite handoff previews to admission across stages and drains', () => {
    const c = checkout();
    c.task('begin', 't');
    const scope = [issue];
    const bind = (stage: string, drain: string) =>
      c.task('drain', 't', stage, drain, JSON.stringify(scope));
    bind('implement', 'first');
    bind('review', 'first');
    const now = Math.floor(Date.now() / 1000);
    const signal = { available: 8, observedAt: now, expiresAt: now + 60 };
    const needs = { cpu: 1, memory: 1, disk: 1, provider: 1 };
    const snapshot = {
      now,
      deadline: now + 60,
      reconciled: true,
      slotLimit: 4,
      telemetry: {
        cpu: signal,
        memory: signal,
        disk: signal,
        provider: { ...signal, available: 'unreported' }
      }
    };
    const admit = (id: string, stage: Stage, drain = 'first') =>
      c.task(
        'admit',
        't',
        id,
        stage,
        issue,
        head,
        drain,
        '[]',
        JSON.stringify({
          ...snapshot,
          needs,
          queue: stage,
          workers: ['worker-' + id]
        })
      );
    const preview = (drain = 'first') => {
      const attempts = ['implement', 'review'].flatMap((stage) =>
        c
          .task('drain', 't', stage, 'first')
          .drain.attempts.map((row: { finished: boolean }) => ({
            ...row,
            ref: issue,
            state: row.finished ? 'ended' : 'live'
          }))
      );
      const result = c.run(recipe('coordinate-next'), {
        admission: JSON.stringify({
          ...snapshot,
          scope,
          cap: null,
          attempts,
          candidates: [{ ref: issue, stage: 'review', drain, needs }]
        })
      });
      assert.equal(result.status, 0, result.err);
      return JSON.parse(result.out);
    };

    assert.equal(admit('i', 'implement').state, 'admitted');
    assert.equal(preview().waiting[0].reason, 'worker already owns ' + issue);
    assert.equal(admit('busy', 'review').state, 'outstanding');
    settle(c, 'i', 'awaitingReview');
    assert.deepEqual(
      [preview().start, admit('r', 'review').state],
      [issue, 'admitted']
    );
    settle(c, 'r', 'changesRequested');
    assert.equal(
      preview().waiting[0].reason,
      'already attempted in this drain'
    );
    assert.equal(admit('duplicate', 'review').state, 'attempted');
    assert.equal(c.task('continue', 't').used, 2);

    bind('review', 'next');
    assert.equal(preview('next').start, issue);
    assert.equal(admit('again', 'review', 'next').state, 'admitted');
  });

  it('defers to an existing owner and allows a newly published head after settlement', () => {
    const c = checkout();
    c.task('begin', 't');
    implement(c);
    for (const name of ['review', 'review:42']) {
      assert.equal(c.lock('acquire', name, 'other').status, 0);
      assert.equal(probe(c).status, 10);
      assert.equal(c.lock('release', name, 'other').status, 0);
    }
    assert.equal(dispatch(c, 'r').state, 'admitted');
    assert.equal(state(c, next).state, 'outstanding');
    settle(c, 'r');
    assert.equal(state(c, next).state, 'eligible');
    assert.equal(dispatch(c, 'new-head', next).state, 'admitted');
    assert.equal(probe(c, head, { publishedHead: next }).status, 3);
  });

  it('requires active scope, a current handoff and a proven absence of a verdict', () => {
    const c = checkout();
    c.task('begin', 't');
    assert.equal(probe(c, head, { implementationAdmission: '' }).status, 3);
    implement(c);
    const exclusions: Record<string, string>[] = [
      { taskActive: 'no' },
      { reviewInScope: 'no' },
      { lifecycle: 'reviewing' },
      { held: 'yes' },
      { verdictCoversHandoff: 'unknown' }
    ];
    for (const evidence of exclusions) {
      assert.equal(probe(c, head, evidence).status, 3);
    }
    assert.equal(probe(c, head, { handoffTask: 'other' }).status, 3);
    assert.equal(state(c).used, 1);
  });

  it('keeps the only unknown-capacity start occupied until proven exit', () => {
    const c = checkout();
    c.task('begin', 't');
    implement(c);
    assert.equal(
      c.task(
        'admit',
        't',
        'active',
        'implement',
        'github:octo/skills#43',
        'brief',
        'other-drain',
        '[]',
        reservation('active')
      ).state,
      'admitted'
    );
    const drain = 'bounded-review';
    c.task('drain', 't', 'review', drain, JSON.stringify([issue]));
    const admit = (id: string) => dispatch(c, id, head, drain);

    assert.equal(state(c).used, 2);
    assert.equal(admit('bounded').state, 'capacity');
    assert.equal(state(c).used, 2);
    settle(c, 'active', 'awaitingReview');

    // An auxiliary check can outlive a drain without counting as an issue.
    const check = JSON.stringify({
      item: 'gate:43',
      checks: ['check-43'],
      reconciled: true,
      deadline: Math.floor(Date.now() / 1000) + 60
    });
    assert.equal(c.task('reserve', 't', 'gate', check).state, 'reserved');
    assert.equal(state(c).state, 'eligible');
    assert.equal(admit('bounded').state, 'capacity');
    assert.equal(state(c).used, 2);
    c.task(
      'finish',
      't',
      'gate',
      'complete',
      '[{"id":"check-43","state":"ended","proof":"runner exit"}]'
    );
    assert.equal(admit('bounded').state, 'admitted');
    assert.equal(state(c).state, 'outstanding');
    assert.equal(admit('duplicate').state, 'outstanding');
    settle(c, 'bounded');
    assert.equal(state(c).used, 3);
    assert.equal(probe(c, head, { verdictCoversHandoff: 'yes' }).status, 3);
  });

  it('recovers a failed start and a later same-head handoff', () => {
    const c = checkout();
    c.task('begin', 't');
    implement(c);
    assert.equal(dispatch(c, 'failed').state, 'admitted');
    settle(c, 'failed', 'noStart');
    assert.equal(probe(c, head, { held: 'yes' }).status, 3);
    c.task('continue', 't');
    assert.equal(state(c).state, 'eligible');
    assert.equal(dispatch(c, 'old-drain').state, 'stopped');
    assert.equal(dispatch(c, 'unchanged', head, 'resume').state, 'retryDenied');
    assert.equal(state(c).used, 2);
    assert.equal(
      dispatch(c, 'review', head, 'resume', {
        id: 'failed',
        authorized: true,
        evidence: 'Client restored and preflight passed'
      }).state,
      'admitted'
    );
    settle(c, 'review');
    assert.equal(probe(c, head, { verdictCoversHandoff: 'yes' }).status, 3);
    assert.equal(state(c).state, 'eligible');
    assert.equal(
      dispatch(c, 'confirmation', head, 'confirmation-drain').state,
      'admitted'
    );
  });
});

type Stage =
  | 'review'
  | 'implement'
  | 'refine'
  | 'triage'
  | 'triageInbox'
  | 'aux';
type Candidate = {
  ref: string;
  stage: Stage;
  slots?: 2;
  wait?: { reason: string; until: string };
};
type Attempt = {
  ref: string;
  stage?: Stage;
  state: 'starting' | 'live' | 'unresolved' | 'ended';
  slots?: 2;
};

describe('concurrent queue dispatch', () => {
  for (const caller of ['standalone', 'supervised', 'Captain']) {
    it(`${caller} refills from the live ledger before the slow writer exits`, () => {
      const standalone = caller === 'standalone';
      const world = checkout('refill-', standalone);
      const task = (op: string, ...args: string[]) =>
        world.task(op, 't', ...args);
      const stage = 'implement';
      const drain = 'd';
      const ref = (id: string) => 'local:' + id;
      const scope = ['A', 'B', 'C', 'D', 'E'].map(ref);
      const watchers = Number(caller === 'Captain');
      const now = Math.floor(Date.now() / 1000);
      const signal = {
        available: 2 + watchers,
        observedAt: now,
        expiresAt: now + 90
      };
      const needs = { cpu: 1, memory: 1, disk: 1, provider: 1 };
      const resources = {
        deadline: now + 90,
        reconciled: true,
        telemetry: {
          cpu: signal,
          memory: signal,
          disk: signal,
          provider: signal
        }
      };
      const command = standalone
        ? 'printf %s "$admission" | sh "$skill/templates/work-loop.sh" admit'
        : recipe('coordinate-next');
      assert.equal(task('begin').limits.work, null);
      task('drain', stage, drain, JSON.stringify(scope));
      const observer = watchers
        ? task(
            'reserve',
            'watch',
            JSON.stringify({
              ...resources,
              workers: ['watch'],
              item: 'queue:implement',
              needs
            })
          ).admission
        : null;
      const mutex = (item: string) =>
        [ref('A'), ref('C')].includes(item) ? ['group:schema'] : [];
      const preview = (patch = {}, dependent = false) => {
        const { attempts, remainingItems } = task('drain', stage, drain).drain;
        if (observer) attempts.unshift({ ...observer, priorDrain: true });
        const result = world.run(command, {
          admission: JSON.stringify({
            ...resources,
            now,
            cap: null,
            scope,
            queue: standalone ? stage : undefined,
            attempts: attempts.map(
              (a: { item: string; finished: boolean }) => ({
                ...a,
                ref: a.item,
                state: a.finished ? 'ended' : 'live'
              })
            ),
            candidates: remainingItems.map((item: string) => ({
              ref: item,
              stage,
              drain,
              needs,
              mutex: mutex(item),
              wait: dependent && item === ref('C') ? dependency.wait : undefined
            })),
            ...patch
          })
        });
        assert.equal(result.status, 0, result.err);
        return JSON.parse(result.out);
      };
      const request = (id: string, patch = {}) =>
        task(
          'admit',
          id,
          stage,
          ref(id),
          'rev',
          drain,
          JSON.stringify(mutex(ref(id))),
          JSON.stringify({
            ...resources,
            queue: stage,
            workers: [id],
            needs,
            ready: [],
            ...patch
          })
        );
      const events: string[] = [];
      const start = (id: string, used: number) => {
        assert.equal(preview().start, ref(id));
        const grant = request(id);
        assert.deepEqual([grant.state, grant.used], ['admitted', used]);
        events.push('+' + id);
      };
      const finish = (id: string) =>
        task(
          'finish',
          id,
          id === 'watch' ? 'complete' : 'awaitingReview',
          JSON.stringify([{ id, state: 'ended', proof: 'exit-' + id }])
        );
      for (const cpu of [undefined, { ...signal, available: 0 }]) {
        const patch = { telemetry: { ...resources.telemetry, cpu } };
        assert.equal(preview(patch).start, null);
        const held = request('A', patch);
        assert.deepEqual([held.state, held.used], ['capacity', 0]);
      }
      start('A', 1);
      const narrow = { slotLimit: 1 + watchers };
      assert.equal(preview(narrow).start, null);
      assert.equal(request('B', narrow).state, 'capacity');
      start('B', 2);
      const full = preview();
      assert.equal(full.start, null);
      assert.equal(full.waiting[0].reason, 'mutex with local:A');
      assert.equal(request('C').state, 'mutex');
      // Handoff arrived. Only the later exit frees B's place.
      assert.equal(request('D').state, 'capacity');
      assert.equal(finish('B').used, 2);
      events.push('-B');
      const restart = task('continue');
      assert.equal(restart.outstanding.length, 1 + watchers);
      assert.equal(finish('B').used, 2);
      assert.equal(request('A').state, 'outstanding');
      assert.equal(
        preview().waiting[0].until,
        'that worker releases the mutex'
      );
      start('D', 3);
      assert.equal(finish('A').used, 3);
      events.push('-A');
      const blocked = preview({}, true);
      assert.equal(blocked.waiting[0].until, dependency.wait.until);
      assert.equal(blocked.start, ref('E'));
      assert.equal(
        request('C', { wait: dependency.wait }).reason,
        dependency.wait.reason
      );
      start('C', 4);
      assert.deepEqual(events, ['+A', '+B', '-B', '+D', '-A', '+C']);
      finish('D');
      const stop = { stopped: 'operator stop' };
      assert.equal(preview(stop).start, null);
      assert.equal(request('E', stop).reason, stop.stopped);
      assert.equal(finish('C').used, 4);
      if (observer) finish('watch');
      assert.deepEqual(task('continue').outstanding, []);
    });
  }

  const slow = { ref: 'slow', stage: 'implement' } as const;
  const fast = { ref: 'fast', stage: 'implement' } as const;
  const sibling = { ref: 'sibling', stage: 'implement' } as const;
  const refine = { ref: 'brief', stage: 'refine' } as const;
  const dependency = {
    ref: 'dependent',
    stage: 'implement',
    wait: { reason: 'prerequisite still open', until: 'confirmed dev merge' }
  } as const;

  function choose(
    world: ReturnType<typeof checkout>,
    candidates: Candidate[],
    attempts: Attempt[],
    cpu: number | undefined,
    stopped?: string,
    cap = 9,
    provider: number | 'unreported' = 5
  ) {
    const now = 100;
    const demand = <T extends Candidate | Attempt>(row: T) => ({
      ...row,
      needs: {
        cpu: row.slots ?? 1,
        memory: 1,
        disk: 1,
        provider: row.slots ?? 1
      }
    });
    const signal = (available: number) => ({
      available,
      observedAt: now,
      expiresAt: now + 60
    });
    const result = world.run(recipe('coordinate-next'), {
      admission: JSON.stringify({
        candidates: candidates.map(demand),
        attempts: attempts.map(demand),
        now,
        deadline: now + 60,
        wakeAt: now + 8,
        reconciled: true,
        telemetry: {
          cpu: cpu === undefined ? undefined : signal(cpu),
          memory: signal(5),
          disk: signal(5),
          provider: {
            ...signal(5),
            available: provider,
            verified: ['adapter', 'account', 'scope', 'slots'],
            overlap: {
              ...signal(1),
              slots: 1,
              verified: ['adapter', 'account', 'scope', 'slots']
            }
          }
        },
        stopped,
        scope: null,
        cap
      })
    });
    assert.equal(result.status, 0, result.err);
    return JSON.parse(result.out) as {
      action: 'start' | 'wait' | 'finish';
      start: string | null;
      stage: Stage | null;
      wakeAt: number | null;
      waiting: { ref: string; reason: string; until: string }[];
    };
  }

  for (const warm of [true, false]) {
    it(`matches mixed selection to atomic admission with ${warm ? 'fresh' : 'expired'} overlap`, () => {
      const world = checkout();
      world.task('begin', 't');
      const now = Math.floor(Date.now() / 1000);
      const signal = { available: 8, observedAt: now, expiresAt: now + 60 };
      const verified = ['adapter', 'account', 'scope', 'slots'];
      const needs = { cpu: 1, memory: 1, disk: 1, provider: 1 };
      const snapshot = (expiresAt: number) => ({
        now,
        deadline: now + 60,
        reconciled: true,
        slotLimit: 4,
        telemetry: {
          cpu: signal,
          memory: signal,
          disk: signal,
          provider: {
            ...signal,
            available: 'unreported',
            verified,
            overlap: { verified, slots: 1, observedAt: now - 1, expiresAt }
          }
        }
      });
      const reserve = (id: string, stage: Stage, expiresAt: number) =>
        world.task(
          'admit',
          't',
          id,
          stage,
          'local:' + id,
          'rev',
          stage,
          '[]',
          JSON.stringify({
            ...snapshot(expiresAt),
            needs,
            workers: [id],
            queue: stage
          })
        );
      const first = reserve('first', 'implement', now);
      assert.equal(first.state, 'admitted');
      const expiresAt = warm ? now + 60 : now;
      const result = world.run(recipe('coordinate-next'), {
        admission: JSON.stringify({
          ...snapshot(expiresAt),
          scope: null,
          cap: null,
          attempts: [{ ...first.admission, ref: 'local:first', state: 'live' }],
          candidates: [
            { ref: 'local:brief', stage: 'refine', needs },
            { ref: 'local:review', stage: 'review', needs }
          ]
        })
      });
      assert.equal(result.status, 0, result.err);
      const preview = JSON.parse(result.out);
      const review = reserve('review', 'review', expiresAt);
      const brief = reserve('brief', 'refine', expiresAt);
      assert.equal(brief.state, 'capacity');
      assert.deepEqual(
        [preview.start, review.state, review.used],
        warm ? ['local:review', 'admitted', 2] : [null, 'capacity', 1]
      );
      assert.deepEqual(
        preview.waiting.map(({ reason }: { reason: string }) => reason),
        warm ? [] : [review.reason, brief.reason]
      );
    });
  }
  it('dispatches one stage per issue and skips an occupied intake writer', () => {
    const world = checkout();
    const assessment = { ref: 'local:1', stage: 'triageInbox' } as const;
    const brief = { ref: assessment.ref, stage: 'refine' } as const;
    const other = { ...brief, ref: 'local:2' };
    const next = (rows: Candidate[], active: Attempt[] = []) =>
      choose(world, rows, active, 3, undefined, 9, 'unreported');
    const rows = [assessment, brief, other];
    const first = next(rows);
    assert.deepEqual([first.start, first.stage], ['local:1', 'refine']);
    const second = next(rows, [{ ref: assessment.ref, state: 'live' }]);
    assert.deepEqual([second.start, second.stage], ['local:2', 'refine']);
    assert.equal(second.waiting.length, 1);
    const held = { ...brief, wait: dependency.wait };
    assert.equal(next([assessment, held, other]).start, 'local:2');
    assert.equal(next([assessment, held]).stage, null);
    const inbox = next([assessment]);
    assert.deepEqual([inbox.start, inbox.stage], ['local:1', 'triageInbox']);
    const routed = { ...assessment, stage: 'triage' } as const;
    const mixed = next([assessment, routed]);
    assert.deepEqual([mixed.start, mixed.stage], ['local:1', 'triage']);
    assert.equal(
      next([routed, assessment], [{ ref: assessment.ref, state: 'live' }])
        .waiting.length,
      1
    );
  });

  it('offers every fitting queue a turn even with a new review on each refill', () => {
    const world = checkout();
    const attempts: Attempt[] = [];
    const next = () => {
      const rows = (
        [refine, slow, { ref: 'review', stage: 'review' }] as const
      ).map((row) => ({
        ...row,
        ref: row.ref + attempts.filter((a) => a.stage === row.stage).length
      }));
      const grant = choose(world, rows, attempts, 1);
      const job = rows.find(({ ref }) => ref === grant.start);
      assert.ok(job);
      attempts.push({ ...job, state: 'ended' });
      return grant.stage;
    };
    assert.deepEqual(Array.from({ length: 6 }, next), [
      'review',
      'implement',
      'refine',
      'review',
      'implement',
      'refine'
    ]);
    const review = { ref: 'urgent', stage: 'review' } as const;
    const afterReview = attempts.slice(0, 1);
    const pair = { ...refine, slots: 2 } as const;
    assert.equal(
      choose(world, [dependency, pair, review], afterReview, 1).start,
      'urgent'
    );
    assert.equal(
      choose(world, [dependency, pair, review], afterReview, 2).start,
      'brief'
    );
  });

  it('offers a waiting Captain queue a turn before the next review', () => {
    const world = checkout();
    const watch = { ref: 'queue:implement', stage: 'aux' } as const;
    const first = { ref: 'queue:review', stage: 'aux' } as const;
    assert.equal(choose(world, [watch, first, slow], [], 2).start, first.ref);
    const unrelated = ['ci:job', 'queue:other', 'queue:triageInbox'].map(
      (ref) => ({ ...watch, ref })
    );
    assert.equal(choose(world, unrelated, [], 2).start, null);
    const review = { ref: 'new', stage: 'review' } as const;
    const live = { ref: 'old', stage: 'review', state: 'live' } as const;
    const next = (cpu: number) =>
      choose(world, [review, watch], [live], cpu, undefined, 9, 'unreported');
    assert.deepEqual([next(2).start, next(1).start], [watch.ref, null]);
    const owner = { ...first, state: 'live' } as const;
    assert.equal(choose(world, [review, slow], [owner], 2).start, slow.ref);
  });

  it('refills intake while an unrelated implementation and a slow brief survive', () => {
    const world = checkout();
    const triage = { ref: 'assessment', stage: 'triage' } as const;
    const active: Attempt[] = [{ ref: 'impl', state: 'live' }];
    const next = (provider: number | 'unreported') =>
      choose(
        world,
        [triage, refine, { ...refine, ref: 'second' }],
        active,
        3,
        undefined,
        9,
        provider
      ).start;
    assert.equal(next('unreported'), 'brief');
    active.push({ ref: 'brief', state: 'live' });
    assert.equal(next('unreported'), null);
    assert.equal(next(3), 'second');
    active.push({ ref: 'second', state: 'live' });
    assert.equal(next(3), null);
    active[2]!.state = 'ended';
    assert.equal(choose(world, [triage], active, 3).start, 'assessment');
  });

  it('reconsiders handoffs after each exit even with one worker', (t) => {
    const world = checkout();
    const duration = { slow: 30, fast: 5, sibling: 7, brief: 8 };

    function replay(cpu: number) {
      let now = 0;
      let handoff = -1;
      let firstReview = -1;
      let fastReview = -1;
      let overlap = false;
      let refinementOverlap = false;
      const ready: Candidate[] = [slow, fast, dependency, sibling, refine];
      const attempts: (Attempt & { end: number })[] = [];
      const finished: string[] = [];
      const starts: string[] = [];

      for (;;) {
        const live = attempts.filter(({ state }) => state === 'live');
        const { start } = choose(world, ready, attempts, cpu);
        if (start) {
          const index = ready.findIndex(({ ref }) => ref === start);
          const [candidate] = ready.splice(index, 1);
          assert.ok(candidate);
          const drain = candidate.stage;
          starts.push(`${drain}:${start}`);
          const slowIsLive = live.some(({ ref }) => ref === slow.ref);
          if (drain === 'review') {
            if (firstReview === -1) firstReview = now;
            if (start === fast.ref) {
              fastReview = now;
              overlap = slowIsLive;
            }
          }
          if (drain === 'refine') refinementOverlap = slowIsLive;
          attempts.push({
            ...candidate,
            state: 'live',
            end:
              now +
              (drain === 'review'
                ? 6
                : duration[start as keyof typeof duration])
          });
          continue;
        }
        if (live.length === 0) break;
        now = Math.min(...live.map(({ end }) => end));
        for (const candidate of live.filter(({ end }) => end === now)) {
          candidate.state = 'ended';
          if (candidate.stage === 'implement') {
            if (candidate.ref === fast.ref) handoff = now;
            ready.push({ ref: candidate.ref, stage: 'review' });
          } else {
            finished.push(candidate.ref);
          }
        }
      }
      assert.equal(new Set(starts).size, starts.length);
      assert.deepEqual(finished.sort(), ['brief', 'fast', 'sibling', 'slow']);
      return {
        firstReview,
        handoffDelay: fastReview - handoff,
        total: now,
        overlap,
        refinementOverlap,
        waiting: ready.map(({ ref }) => ref),
        interventions: 0
      };
    }

    const parallel = replay(3);
    const serial = replay(1);
    t.diagnostic(JSON.stringify({ simulatedTicks: { parallel, serial } }));
    assert.deepEqual(parallel, {
      firstReview: 5,
      handoffDelay: 0,
      total: 36,
      overlap: true,
      refinementOverlap: true,
      waiting: ['dependent'],
      interventions: 0
    });
    assert.deepEqual(serial, {
      firstReview: 30,
      handoffDelay: 0,
      total: 68,
      overlap: false,
      refinementOverlap: false,
      waiting: ['dependent'],
      interventions: 0
    });
  });

  it('keeps an uncertain start occupied and freezes dispatch on cancellation', () => {
    const world = checkout();
    const review = { ref: 'fast', stage: 'review' } as const;
    const starting = [{ ref: 'fast', state: 'starting' }] as const;
    const recovered = choose(
      world,
      [review, dependency, refine],
      [...starting],
      2
    );
    assert.equal(recovered.start, 'brief');
    assert.deepEqual(
      recovered.waiting.map(({ ref }) => ref),
      ['fast', 'dependent']
    );
    assert.equal(choose(world, [review, refine], [...starting], 1).start, null);
    assert.equal(
      choose(world, [review, refine], [...starting], 3, 'user stop').start,
      null
    );
  });

  it('reserves both consensus slots under one admission through restart', () => {
    const world = checkout();
    const pair = {
      ref: 'github:octo/app#1',
      stage: 'refine',
      slots: 2
    } as const;
    const review = { ref: 'github:octo/app#2', stage: 'review' } as const;
    const busy = [{ ref: slow.ref, state: 'live' }] as const;

    assert.equal(choose(world, [pair], [...busy], 2).action, 'wait');
    assert.equal(choose(world, [pair], [...busy], 3).start, pair.ref);
    assert.equal(choose(world, [pair], [], 1).start, null);
    const missing = choose(world, [pair], [], undefined);
    assert.equal(missing.start, null);
    assert.equal(missing.wakeAt, 108);
    assert.equal(choose(world, [pair, slow], [], undefined).start, null);
    assert.equal(
      choose(world, [pair, slow, refine], [], undefined).start,
      null
    );
    for (const state of ['starting', 'live', 'unresolved'] as const) {
      const attempts = [{ ref: pair.ref, state, slots: pair.slots }];
      const decision = choose(world, [pair, review], attempts, 2);
      assert.equal(decision.action, 'wait');
      assert.equal(decision.start, null);
      assert.match(
        decision.waiting.find(({ ref }) => ref === pair.ref)?.reason ?? '',
        /already owns/
      );
      assert.equal(
        choose(world, [pair, review], attempts, 3, undefined, 2).start,
        review.ref
      );
    }
    const ended = [
      { ref: pair.ref, state: 'ended', slots: pair.slots }
    ] as const;
    assert.equal(choose(world, [review], [...ended], 2).start, review.ref);
  });
});

describe('coordinator refusals', () => {
  const decline = (
    c: ReturnType<typeof checkout>,
    vars: Record<string, string> = {}
  ) =>
    c.run(
      `read_effects() {
        test "$1" = "$action" || exit 2
        if [ -f merged-head ]; then
          printf 'Confirmed merge at %s\\n' "$(cat merged-head)"
        fi
        cat pending-claim
        return 1
      }
      release_idle_owned() {
        test "$1" = "$action" || exit 2
        if [ "$uncertain" = yes ]; then
          sh "$skill/templates/worklock.sh" release implement:744 coordinator >/dev/null
        fi
      }
      ${recipe('coordinator-refusal')}
      printf 'Started %s\\n' "$next_work"`,
      {
        action: 'merge #10',
        reason: 'declined',
        remaining: 'review #11 and close #10',
        next_work: 'review #11',
        decision: 'authorize merge #10',
        scope: 'action',
        uncertain: 'no',
        ...vars
      }
    );

  it('reports the refusal before starting the independent review', () => {
    const r = decline(checkout());
    assert.equal(r.status, 0, r.err);
    assert.deepEqual(r.out.split('\n'), [
      'Stopped merge #10 (declined). Remaining: review #11 and close #10. Decision: authorize merge #10.',
      'Started review #11'
    ]);
  });

  it('records a landed effect once and leaves an uncertain claim and foreign lock intact', () => {
    const c = checkout();
    const head = c.git('rev-parse', 'HEAD');
    writeFileSync(join(c.dir, 'merged-head'), `${head}\n`);
    writeFileSync(join(c.dir, 'pending-claim'), 'Pending claim #11\n');
    assert.equal(c.lock('acquire', 'implement:744', 'coordinator').status, 0);
    assert.equal(c.lock('acquire', 'review:11', 'another-worker').status, 0);
    const r = decline(c, {
      action: 'merge #10 and claim #11',
      reason: 'reply lost',
      remaining: 'claim #11 and review #12',
      next_work: 'review #12',
      decision: 'none',
      uncertain: 'yes'
    });
    assert.equal(r.status, 0, r.err);
    assert.deepEqual(r.out.split('\n'), [
      'Stopped merge #10 and claim #11 (reply lost). Remaining: claim #11 and review #12. Decision: none.',
      `Confirmed merge at ${head}`,
      'Pending claim #11',
      'Reconciliation incomplete: merge #10 and claim #11',
      'Started review #12'
    ]);
    assert.equal(c.lock('judge', 'implement:744').status, 0);
    assert.match(c.lock('judge', 'review:11').stdout, /run=another-worker/);
    assert.equal(
      readFileSync(join(c.dir, 'pending-claim'), 'utf8'),
      'Pending claim #11\n'
    );
  });

  it('reports an unmet unattended approval and continues independent work', () => {
    const r = decline(checkout(), {
      reason: 'no standing approval unattended'
    });
    assert.equal(r.status, 0, r.err);
    assert.match(
      r.out,
      /no standing approval unattended.*\nStarted review #11$/
    );
  });

  it('reports a blocked result when no independent work remains', () => {
    const r = decline(checkout(), {
      reason: 'no standing approval unattended',
      remaining: 'merge #10 and close #10',
      next_work: ''
    });
    assert.equal(r.status, 1, r.err);
    assert.deepEqual(r.out.split('\n'), [
      'Stopped merge #10 (no standing approval unattended). Remaining: merge #10 and close #10. Decision: authorize merge #10.',
      'Blocked: merge #10 (no standing approval unattended). Decision: authorize merge #10.'
    ]);
  });

  it('honors an explicit scoped stop and still runs independent work', () => {
    const r = decline(checkout(), {
      reason: 'operator stopped #10',
      decision: 'none'
    });
    assert.equal(r.status, 0, r.err);
    assert.match(
      r.out,
      /^Stopped merge #10 \(operator stopped #10\).*\nStarted review #11$/
    );
  });

  for (const reason of [
    'authority revoked for the run',
    'tracker unavailable',
    'mandatory gate unavailable'
  ])
    it(`blocks all further work when the ${reason}`, () => {
      const r = decline(checkout(), { reason, scope: 'run', decision: 'none' });
      assert.equal(r.status, 1, r.err);
      assert.match(r.out, /\nBlocked: merge #10/);
      assert.doesNotMatch(r.out, /Started/);
    });
});

describe('the upkeep commits are pushed under the push lock, or stay local', () => {
  const committed = { pr: { base: 'dev' }, work: { branch: 'branch:dev' } };
  /** The pass's own worktree and branch. The checkout stays on its `dev`. */
  const pass = (config: object = committed) => {
    const c = checkout();
    writeFileSync(
      join(c.dir, '.tituskirch-skills.json'),
      JSON.stringify(config)
    );
    c.git('add', '-A');
    c.git('commit', '-q', '-m', 'chore: settings');
    c.git('push', '-q', 'origin', 'dev');
    const tree = join(c.dir, '..', 'maintain-1');
    c.git('worktree', 'add', '-q', '-b', 'maintain/1', tree, 'origin/dev');
    return { ...c, commit: (file: string) => c.commit(file, tree) };
  };
  const push = (
    c: ReturnType<typeof checkout>,
    made: string[],
    vars: Record<string, string> = {}
  ) =>
    c.run(recipe('upkeep-push'), {
      run: 'run-1',
      deadline: String(Math.floor(Date.now() / 1000) + 60),
      branch: 'branch:dev',
      base: 'dev',
      upkeep: 'maintain/1',
      made: made.join('\n'),
      ...vars
    });

  it('pushes the maintenance branch, not the local base, and gives the lock back', () => {
    const c = pass();
    writeFileSync(join(c.dir, 'mine.md'), 'mine\n');
    c.git('add', '-A');
    c.git('commit', '-q', '-m', 'chore: not pushed yet');
    const local = c.git('rev-parse', 'dev');
    const made = [c.commit('a.md'), c.commit('b.md')];
    const r = push(c, made);
    assert.equal(r.status, 0, r.out + r.err);
    assert.match(r.out, /^pushed/m);
    assert.equal(c.remote(), made[1]);
    assert.equal(c.git('rev-parse', 'dev'), local);
    assert.equal(c.lock('judge', 'push:dev').stdout.trim(), 'free');
  });

  const staysLocal = (
    c: ReturnType<typeof checkout>,
    r: ReturnType<typeof push>,
    why: RegExp
  ) => {
    assert.equal(r.status, 1, r.out + r.err);
    assert.match(r.out, why);
    assert.equal(c.lock('judge', 'push:dev').stdout.trim(), 'free');
  };

  // Git writes the pushed commit to the first fetch mapping that covers the branch.
  const local = '+refs/heads/dev:refs/heads/dev';
  const tracking = '+refs/heads/*:refs/remotes/origin/*';
  for (const { mappings, held } of [
    { mappings: [local, tracking], held: true },
    { mappings: ['+refs/*:refs/*'], held: true },
    { mappings: [tracking, local], held: false },
    { mappings: ['+refs/heads/main:refs/heads/main'], held: false }
  ])
    it(`${held ? 'holds the push' : 'pushes'} and leaves the local base alone with ${mappings.join(' ')}`, () => {
      const c = pass();
      const before = c.git('rev-parse', 'refs/heads/dev');
      const theirs = c.remote();
      c.git('config', '--unset-all', 'remote.origin.fetch');
      for (const mapping of mappings)
        c.git('config', '--add', 'remote.origin.fetch', mapping);
      // Read by its short name, this branch would hide the commit from the push.
      const mine = c.commit('a.md');
      c.git('branch', 'origin/dev', mine);
      const r = push(c, [mine]);
      if (held)
        staysLocal(c, r, /^local: .*refs\/heads\/dev.*remote\.origin\.fetch/m);
      else assert.equal(r.status, 0, r.out + r.err);
      assert.equal(c.remote(), held ? theirs : mine);
      assert.equal(c.git('rev-parse', 'refs/heads/dev'), before);
    });

  it('gives the hooks of the repository the name of the remote', () => {
    const c = pass();
    const before = c.remote();
    const hook = join(c.dir, '.git/hooks/pre-push');
    mkdirSync(dirname(hook), { recursive: true });
    writeFileSync(hook, '#!/bin/sh\n[ "$1" != origin ]\n', { mode: 0o755 });
    staysLocal(c, push(c, [c.commit('a.md')]), /^local: the push was refused/m);
    assert.equal(c.remote(), before);
  });

  it('keeps them local when the remote refuses the push, and never forces it', () => {
    const c = pass();
    const theirs = c.landElsewhere();
    const mine = c.commit('a.md');
    staysLocal(c, push(c, [mine]), /^local: .*refused/m);
    assert.equal(c.remote(), theirs);
    assert.equal(c.git('rev-parse', 'maintain/1'), mine);
  });

  it('keeps them local where work.branch does not name the base', () => {
    for (const branch of ['worktree', 'branch:next', '']) {
      const c = pass();
      const before = c.remote();
      staysLocal(c, push(c, [c.commit('a.md')], { branch }), /^local: /m);
      assert.equal(c.remote(), before, branch);
    }
  });

  it('keeps them local where the pushed config leaves the base to detection', () => {
    const c = pass({ work: committed.work });
    const before = c.remote();
    staysLocal(c, push(c, [c.commit('a.md')]), /does not commit pr\.base/);
    assert.equal(c.remote(), before);
  });

  it('pushes nothing where a commit the pass did not make would go along', () => {
    const c = pass();
    const before = c.remote();
    const theirs = c.commit('theirs.md');
    const first = c.commit('a.md');
    const store = c.commit('.agents/issues/0001-x.md');
    const mine = c.commit('b.md');
    const r = push(c, [first, mine]);
    staysLocal(c, r, new RegExp(`^local: .*${store}.*${theirs}`, 'm'));
    assert.equal(c.remote(), before);
  });

  it('makes no exception for a local tracker’s store commit', () => {
    const c = pass();
    const before = c.remote();
    const store = c.commit('.agents/issues/0001-x.md');
    const r = push(c, [c.commit('a.md')]);
    staysLocal(c, r, new RegExp(`^local: .*${store}`, 'm'));
    assert.equal(c.remote(), before);
  });

  it('publishes the last upkeep commit, never a commit that came after its gate', () => {
    const c = pass();
    const made = [c.commit('a.md'), c.commit('b.md')];
    const later = c.commit('.agents/issues/0001-x.md');
    const r = push(c, made);
    assert.equal(r.status, 0, r.out + r.err);
    assert.equal(c.remote(), made[1]);
    assert.equal(c.git('rev-parse', 'maintain/1'), later);
  });

  it('waits behind a review’s gate and pushes once it is released', () => {
    const c = pass();
    c.lock('acquire', 'gate:dev', 'review-1', '7');
    const before = c.remote();
    const mine = c.commit('a.md');
    assert.equal(push(c, [mine]).status, 10);
    assert.equal(c.remote(), before);
    assert.equal(c.lock('release', 'gate:dev', 'review-1').status, 0);
    assert.equal(push(c, [mine]).status, 0);
    assert.equal(c.remote(), mine);
    assert.equal(c.lock('judge', 'push:dev').status, 0);
  });

  it('asks to be called again while the gate runs on, keeping its place', () => {
    const c = pass();
    const before = c.remote();
    c.lock('acquire', 'gate:dev', 'review-1', '7');
    const mine = c.commit('a.md');
    const r = push(c, [mine]);
    assert.equal(r.status, 10, r.out + r.err);
    assert.match(r.out, /^waiting/m);
    assert.equal(c.remote(), before);
    assert.equal(c.lock('judge', 'push:dev').status, 10);
    staysLocal(c, push(c, [mine], { deadline: '0' }), /deadline/);
    assert.equal(c.remote(), before);
  });

  it('says there is nothing to push when the pass made no commit', () => {
    const c = pass();
    const r = push(c, []);
    assert.equal(r.status, 0);
    assert.match(r.out, /^nothing to push/m);
  });
});

const HEAD = '3f2a9c1e5b7d40a8c6e2f19b3d5a7c0e8f4b6d21';
const FENCE = '```';

/** A verdict as review-issue writes it: the opening line, the record, the finding lines. */
const verdict = (
  record: unknown,
  { outcome = 'accepted', sha = HEAD, rest = '' } = {}
) =>
  [
    `AI review — ${outcome} (commit ${sha}): the export works as approved.`,
    '',
    ...(record === undefined
      ? []
      : [
          '### Findings record',
          '',
          `${FENCE}json`,
          typeof record === 'string' ? record : JSON.stringify(record, null, 2),
          FENCE,
          ''
        ]),
    rest
  ].join('\n');

const finding = (severity: string, id = 'export/partial-file') => ({
  kind: 'hardening',
  severity,
  blocking: false,
  id
});

describe('an accepting verdict decides whether its issue may be closed', () => {
  const judge = (body: string) => {
    const r = checkout().run(recipe('close-verdict'), { body, head: HEAD });
    assert.equal(r.status, 0, r.err);
    return r.out;
  };

  it('closes where no finding of severity high is recorded', () => {
    assert.equal(judge(verdict({ version: 1, findings: [] })), 'close');
    assert.equal(
      judge(
        verdict({ version: 1, findings: [finding('medium'), finding('low')] })
      ),
      'close'
    );
  });

  it('keeps it open for a high finding, a hint included, and names it', () => {
    const record = {
      version: 1,
      findings: [finding('low'), finding('high', 'export/data-loss')]
    };
    assert.equal(judge(verdict(record)), 'open: high finding export/data-loss');
  });

  it('keeps it open where the record is missing or cannot be read', () => {
    for (const record of [
      undefined,
      '{ not json',
      { version: 2, findings: [] },
      { version: 1 },
      { version: 1, findings: [finding('severe')] },
      { version: 1, findings: [{ kind: 'style' }] },
      { version: 1, findings: [{ ...finding('low'), kind: undefined }] },
      { version: 1, findings: [{ ...finding('low'), kind: 'other' }] },
      { version: 1, findings: [{ ...finding('low'), blocking: undefined }] },
      { version: 1, findings: [{ ...finding('low'), blocking: 'false' }] },
      { version: 1, findings: [{ ...finding('low'), id: '' }] }
    ])
      assert.match(
        judge(verdict(record)),
        /^open: .*record/,
        JSON.stringify(record)
      );
  });

  it('reads the verdict’s own record, never one quoted further down', () => {
    const quoted = verdict({ version: 1, findings: [] });
    assert.match(judge(verdict(undefined, { rest: quoted })), /^open: /);
    assert.equal(
      judge(
        verdict({ version: 1, findings: [finding('high')] }, { rest: quoted })
      ),
      'open: high finding export/partial-file'
    );
  });

  it('takes only an accept of the head that was judged', () => {
    const clean = { version: 1, findings: [] };
    assert.match(
      judge(verdict(clean, { outcome: 'changes requested' })),
      /^open: /
    );
    assert.match(judge(verdict(clean, { sha: 'a'.repeat(40) })), /^open: /);
    assert.equal(
      judge(verdict(clean).replace('(commit', '(head')),
      'close',
      'a pull request verdict names its head'
    );
    assert.equal(
      judge(
        verdict(clean).replace(
          `(commit ${HEAD})`,
          `(review 2 of 6, head \`${HEAD}\`)`
        )
      ),
      'close',
      'the round stated first and the SHA as code'
    );
    assert.equal(judge(verdict(clean).replaceAll('\n', '\r\n')), 'close');
  });
});

describe('closing needs the switch as committed, for the tracker this run uses', () => {
  const approval = (
    committed: object | null,
    current: object,
    vars: Record<string, string> = {},
    global?: object,
    dirty?: object
  ) => {
    const c = checkout();
    const file = join(c.dir, '.tituskirch-skills.json');
    if (committed) {
      writeFileSync(file, JSON.stringify(committed));
      c.commit('config-committed.md');
    }
    c.git('push', '-q', 'origin', 'dev');
    const governing = c.remote();
    const before = committed ? c.git('rev-parse', 'HEAD~1') : governing;
    const tip = vars.notShipped ? before : governing;
    c.git('push', '-q', 'origin', tip + ':refs/heads/main');
    writeFileSync(file, JSON.stringify(current));
    if (current !== committed) c.commit('local-policy.md');
    if (dirty) writeFileSync(file, JSON.stringify(dirty));
    if (global) {
      const dir = join(c.dir, 'xdg', 'tituskirch-skills');
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'config.json'), JSON.stringify(global));
      vars = { ...vars, XDG_CONFIG_HOME: join(c.dir, 'xdg') };
    }
    c.git('remote', 'set-url', 'origin', 'https://github.com/o/r.git');
    c.stub('gh', `${forgeIdentity('github', ['github.com/o/r'])}\nexit 1`);
    const r = c.run(
      `resolved=$(sh "$skill/templates/resolve-config.sh") || exit 1
destination=$(sh "$skill/templates/resolve-config.sh" --forge --remote origin --provider github) || exit 1
${recipe('close-approval')}`,
      {
        governing,
        head: governing,
        defaultBranch: 'main',
        defaultTip: tip,
        ...vars,
        ...(vars.squash ? { landed: governing } : {})
      }
    );
    assert.equal(r.status, 0, r.err);
    return r.out;
  };
  const base = { pr: { base: 'dev' }, work: { tracker: 'github' } };
  const on = { ...base, superviseRepo: { closeAccepted: true } };

  it('is off by default and on where the repo committed it', () => {
    assert.equal(approval(base, base), 'false');
    assert.equal(approval(on, on), 'true');
  });

  it('refuses a global opt-in or a global destination', () => {
    assert.equal(
      approval(base, base, {}, { superviseRepo: on.superviseRepo }),
      'false'
    );
    const withoutBase = { work: on.work, superviseRepo: on.superviseRepo };
    assert.equal(
      approval(withoutBase, withoutBase, {}, { pr: base.pr }),
      'false'
    );
  });

  it('requires pushed authority and respects a later local commit', () => {
    assert.equal(approval(base, on), 'false');
    assert.equal(approval(null, on), 'false');
    assert.equal(approval(on, base), 'false');
    assert.equal(approval(on, { ...on, superviseRepo: false }), 'false');
    assert.equal(approval(on, on, {}, undefined, base), 'true');
    assert.equal(approval(base, base, {}, undefined, on), 'false');
    assert.equal(approval(on, { ...on, work: false }), 'false');
    assert.equal(approval(on, { ...on, attended: true }), 'false');
  });

  it('covers only the tracker and the base it was committed with', () => {
    for (const moved of [
      { work: { tracker: 'gitlab' } },
      { forgeHost: 'git.example.com' },
      { pr: { base: 'main' } },
      {
        work: { tracker: 'github', linear: { states: { done: 'Cancelled' } } }
      }
    ])
      assert.equal(
        approval(on, { ...on, ...moved }),
        'false',
        JSON.stringify(moved)
      );
  });

  it('covers only the Linear workspace it was committed with, wherever the key stands', () => {
    const linear = (work: object, issue: object = {}) => ({
      pr: { base: 'dev' },
      superviseRepo: { closeAccepted: true },
      issue: { linear: issue },
      work: {
        tracker: 'linear',
        labels: { repo: 'app' },
        linear: {
          team: 'ENG',
          statuses: ['Todo', 'Accepted'],
          states: { accepted: 'Accepted', done: 'Done' },
          ...work
        }
      }
    });
    const alpha = linear({ workspace: 'alpha' });
    assert.equal(approval(alpha, alpha), 'true');
    assert.equal(approval(alpha, alpha, { notShipped: '1' }), 'false');
    assert.equal(
      approval(alpha, alpha, { defaultTip: '1'.repeat(40) }),
      'false'
    );
    assert.equal(approval(alpha, alpha, { defaultBranch: '' }), 'false');
    assert.equal(
      approval(alpha, alpha, { squash: '1', head: '1'.repeat(40) }),
      'true'
    );
    assert.equal(
      approval(alpha, alpha, { squash: '1', head: '1234' }),
      'false'
    );
    const ambiguous = linear({
      workspace: 'alpha',
      states: { accepted: 'Done', done: 'Done' }
    });
    assert.equal(approval(ambiguous, ambiguous), 'false');
    assert.equal(approval(on, on, { notShipped: '1' }), 'true');
    assert.equal(approval(alpha, linear({}, { workspace: 'alpha' })), 'true');
    for (const moved of [
      linear({ workspace: 'beta' }),
      linear({}, { workspace: 'beta' }),
      linear({})
    ])
      assert.equal(approval(alpha, moved), 'false', JSON.stringify(moved));
    // A close on another tracker does not touch that workspace.
    const github = (workspace: string) => ({
      ...on,
      issue: { linear: { workspace } }
    });
    assert.equal(approval(github('alpha'), github('beta')), 'true');
  });

  it('uses the issue tracker by default and rejects a conflicting work override', () => {
    const inherited = {
      pr: base.pr,
      issue: { tracker: 'github' },
      superviseRepo: on.superviseRepo
    };
    assert.equal(
      approval(inherited, inherited, { TITUSKIRCH_SKILLS_UNATTENDED: '1' }),
      'true'
    );
    assert.equal(
      approval(inherited, { ...inherited, work: { tracker: 'gitlab' } }),
      'false'
    );
  });
});

describe('a loop another session holds is waited for, never taken over', () => {
  const wait = (c: ReturnType<typeof checkout>, vars = {}) =>
    c.run(recipe('loop-wait'), {
      lock: 'review',
      wakeAt: String(Math.floor(Date.now() / 1000) + 15),
      deadline: String(Math.floor(Date.now() / 1000) + 30),
      ...vars
    });

  it('ends as soon as the other session releases the lock', () => {
    const c = checkout();
    c.lock('acquire', 'review', 'other');
    c.stub('sleep', `sh '${LOCK}' release review other >/dev/null`);
    assert.equal(wait(c, { deadline: '' }).status, 0);
  });

  it('comes back still held once its time is up', () => {
    const c = checkout();
    c.lock('acquire', 'review', 'other');
    const r = wait(c, { deadline: '0' });
    assert.equal(r.status, 10, r.out + r.err);
    assert.match(r.out, /^run=other$/m);
  });

  it('reports an orphaned lock with its removal command and leaves it', () => {
    const c = checkout();
    c.lock('acquire', 'review', 'other');
    const owner = join(c.dir, '.git/tituskirch-skills/work/review.lock/owner');
    writeFileSync(owner, 'host=h\nrun=other\nissue=\nrefreshed=1\n');
    const r = wait(c);
    assert.equal(r.status, 11, r.out + r.err);
    assert.match(r.out, /^remove=rm -rf /m);
    assert.equal(readFileSync(owner, 'utf8').includes('run=other'), true);
  });
});

describe('repository visits', () => {
  const sources = {
    review: 0,
    implement: 0,
    refine: 0,
    handoffs: 0,
    pending: 0
  };
  const proof = {
    client: true,
    billing: true,
    permissions: true,
    dependencies: true,
    restrictions: true
  };
  const used = { starts: 0, seconds: 0, upkeep: 0 };
  const limits = { starts: 10, seconds: 14400 };
  const base = {
    repo: 'github:o/r',
    destination: 'github.com/o/r|id1|account2',
    tracker: 'github',
    sources,
    proof,
    used,
    limits,
    approvals: 1,
    deadline: Math.floor(Date.now() / 1000) + 3600
  };
  const unattended = { TITUSKIRCH_SKILLS_UNATTENDED: '1' };
  const setup = join(
    ROOT,
    'skills/meta/update-tituskirch-skills/templates/project-store.py'
  );
  const current = { TITUSKIRCH_PROJECT_TOOL: setup };
  function world(config: object = { work: { tracker: 'github' } }) {
    const c = checkout('supervise repo-');
    const commit = (config: object) => {
      writeFileSync(
        join(c.dir, '.tituskirch-skills.json'),
        JSON.stringify(config)
      );
      c.commit('config-committed.md');
    };
    commit(config);
    function probe(
      change: object = {},
      env: Record<string, string> = {},
      skill = SKILL
    ) {
      const r = c.run(
        'printf "%s" "$read" | python3 -I "$skill/templates/visit.py" preflight',
        {
          skill,
          read: JSON.stringify({ ...base, ...change }),
          ...env
        }
      );
      assert.equal(r.status, 0, r.err);
      return JSON.parse(r.out);
    }
    return { ...c, commitConfig: commit, probe };
  }

  it('preflights confirmed uncapped visits while applying repository ceilings', () => {
    const c = world();
    const read = {
      deadline: null,
      sources: { ...sources, implement: 1 },
      limits: { starts: null, seconds: null },
      used: { ...used, starts: 11, seconds: 14401 }
    };
    assert.equal(c.probe(read).outcome, 'start');
    c.commitConfig({ taskAllowance: 3, work: { tracker: 'github' } });
    assert.equal(c.probe(read).outcome, 'limit');
  });
  it('shares one supervisor lock across direct, replayed and workspace attempts', () => {
    const c = world();
    const read = {
      ...base,
      confirmed: true,
      sources: { ...sources, implement: 2 }
    };
    const { binding, destination } = c.probe(read, unattended);
    const entry = {
      repo: base.repo,
      task: 't',
      workspace: 'w',
      supervisor: 's',
      path: c.dir,
      actions: ['implement'],
      limits,
      used,
      deadline: base.deadline,
      binding,
      destination
    };
    const run = (
      mode: string,
      overrides: object = {},
      vars: Record<string, string> = unattended
    ) =>
      c.run(recipe('supervisor-lock') + '\nprintf "%s" "$supervisor"', {
        entry_mode: mode,
        visit: JSON.stringify({ entry, read, ...overrides }),
        ...vars
      });
    const direct = run('direct');
    assert.equal(direct.status, 0, direct.err);
    assert.notEqual(run('workspace').status, 0);
    assert.equal(
      c.lock('release', 'supervisor', direct.out.split('\n')[1]!).status,
      0
    );
    for (const override of [
      { entry: null },
      { read: { ...read, confirmed: false } },
      { entry: { ...entry, path: dirname(c.dir) } },
      { entry: { ...entry, actions: ['review'] } },
      { entry: { ...entry, binding: 'other' } },
      { entry: { ...entry, destination: 'new' } },
      { read: { ...read, deadline: 1 } },
      { entry: { ...entry, used: { ...used, starts: 1 } } }
    ]) {
      assert.notEqual(run('workspace', override).status, 0);
    }
    assert.notEqual(run('workspace', {}, {}).status, 0);
    assert.equal(c.lock('judge', 'supervisor').status, 0);
    const winner = run('workspace');
    assert.equal(winner.status, 0, winner.err);
    assert.notEqual(run('workspace').status, 0);
    assert.equal(run('direct').status, 10);
    assert.equal(c.lock('heartbeat', 'supervisor', 's').status, 0);
    assert.equal(c.lock('release', 'supervisor', 's').status, 0);
  });

  it('keeps quiet distinct from approvals, partial reads, scoped holds and missing proofs', () => {
    const c = world();
    const empty = c.probe();
    assert.equal(empty.outcome, 'quiet');
    assert.equal(empty.approvals, 1);
    const unknown = c.probe({ sources: { ...sources, review: 'unknown' } });
    assert.equal(unknown.outcome, 'unknown');
    const partial = c.probe({
      sources: {
        ...sources,
        implement: { status: 'partial', count: 1 },
        review: 'unknown'
      }
    });
    assert.equal(partial.next, 'implement');
    assert.match(partial.blockers.join(' '), /incomplete/);
    assert.equal(
      c.probe({ sources: { ...sources, handoffs: 1, implement: 1 } }).next,
      'review'
    );
    assert.equal(
      c.probe({ sources: { ...sources, pending: 1 } }).next,
      'reconcile'
    );
    assert.equal(
      c.probe({ sources: { ...sources, review: 'denied' } }).outcome,
      'blocked'
    );
    assert.equal(
      c.probe({ sources: { ...sources, review: 'blocked', refine: 1 } }).next,
      'refine'
    );
    assert.equal(
      c.probe({ proof: { ...proof, client: false } }).outcome,
      'blocked'
    );
    assert.equal(
      c.probe({ proof: {} }).blockers.length,
      Object.keys(proof).length
    );
    assert.equal(c.probe({ tracker: 'gitlab' }).outcome, 'blocked');
    c.commitConfig({ superviseRepo: false });
    assert.equal(c.probe().outcome, 'skipped');
    c.commitConfig({
      work: { tracker: 'github', labels: { awaitingApproval: false } },
      superviseRepo: { review: false }
    });
    assert.deepEqual(c.probe().sources, { implement: 0, pending: 0 });
    c.commitConfig({ work: { tracker: 'github', review: { hardCap: 5 } } });
    const held = c.probe({ sources: { ...sources, review: 1, implement: 1 } });
    assert.equal(held.next, 'implement');
    assert.equal(held.sources.review, 'blocked');
  });

  it('bounds admissions across retries and permits due upkeep under a spent start allowance', () => {
    const c = world({
      taskAllowance: 2,
      pr: { base: 'dev' },
      work: { tracker: 'github', cap: 1 },
      maintainRepo: { schedule: { 'write-docs': true } }
    });
    const maintenance = join(ROOT, 'skills/repo/maintain-repo');
    const check = c.run('sh "$maintenance/templates/schedule.sh" check', {
      maintenance,
      ...checkoutRuntime(maintenance)
    });
    assert.equal(check.status, 0, check.out + check.err);
    const settle = (id: string) =>
      c.task(
        'finish',
        'turns',
        id,
        'complete',
        JSON.stringify([{ id, state: 'ended', proof: 'observed exit' }])
      );
    const reservation = (id: string) =>
      JSON.stringify({
        item: id,
        workers: [id],
        reconciled: true,
        deadline: base.deadline
      });
    const pass = (stage: string) => {
      const row = c.task(
        'admit',
        'turns',
        stage,
        stage,
        'github:o/r#44',
        'revision',
        'drain',
        '[]',
        reservation(stage)
      );
      assert.equal(row.state, 'admitted');
      settle(stage);
      return c.task('continue', 'turns');
    };
    c.task('begin', 'turns', '10');
    const first = pass('review');
    const read = {
      sources: { ...sources, review: 1, implement: 1 },
      stageUsed: { review: first.stages.review.used, implement: 0, refine: 0 },
      used: { ...used, starts: first.used },
      schedule: check.status
    };
    const p = c.probe(read);
    assert.equal(p.next, 'implement');
    assert.equal(p.limits.starts, 2);
    const second = pass('implement');
    const spent = { ...read, used: { ...used, starts: second.used } };
    assert.equal(c.probe(spent).next, 'upkeep');
    const step = 'upkeep:write-docs';
    const reserve = () => c.task('reserve', 'turns', step, reservation(step));
    assert.equal(reserve().state, 'reserved');
    assert.equal(reserve().state, 'outstanding');
    settle(step);
    assert.equal(c.task('continue', 'turns').remaining, 0);
    assert.equal(reserve().state, 'finished');
    assert.equal(c.probe({ ...spent, schedule: 10 }).outcome, 'limit');
    assert.equal(c.probe({ ...spent, deadline: 1 }).outcome, 'limit');
    assert.equal(
      c.probe({ ...spent, used: { ...spent.used, seconds: limits.seconds } })
        .outcome,
      'limit'
    );
    assert.equal(c.probe({ schedule: 10 }).outcome, 'quiet');
    assert.equal(c.probe({ schedule: 9 }).outcome, 'unknown');
    assert.equal(c.probe().outcome, 'unknown');
  });

  it('never turns a denied Linear check into an empty queue or a reconciliation worker', () => {
    const c = world({
      work: { tracker: 'linear' },
      maintainRepo: { schedule: { 'write-docs': true } }
    });
    const read = {
      tracker: 'linear',
      schedule: 10,
      linear: 'complete',
      confirmed: true
    };
    assert.equal(c.probe(read).outcome, 'probe');
    const all = world({
      work: { tracker: 'linear' },
      maintainRepo: { schedule: true }
    });
    assert.deepEqual(
      all.probe({ ...read, schedule: 0, due: ['write-docs'] }).due,
      ['write-docs']
    );
    const before = c.probe({ ...read, schedule: 0, due: ['write-docs'] });
    assert.equal(before.outcome, 'probe');
    assert.deepEqual(before.due, ['write-docs']);
    assert.deepEqual(before.sources, { upkeep: 1 });
    const incomplete = c.probe({ ...read, schedule: 11 });
    assert.equal(incomplete.sources.upkeep, 'unknown');
    assert.ok(incomplete.blockers.some((s: string) => s.includes('upkeep')));
    assert.equal(
      c.probe({ ...read, confirmed: false }, unattended).outcome,
      'probe'
    );
    assert.equal(c.probe(read, unattended).outcome, 'quiet');
    const check = (linear: string, extra: object = {}) =>
      c.probe({ ...read, linear, ...extra }, unattended);
    assert.equal(
      check('complete', { sources: { ...sources, review: 1 } }).next,
      'review'
    );
    assert.equal(check('incomplete').next, 'reconcile');
    const partial = { status: 'partial', count: 2 };
    const counted = { ...sources, review: partial, implement: 1 };
    const pending = check('incomplete', { sources: counted });
    assert.equal(pending.next, 'reconcile');
    assert.deepEqual(pending.sources.review, partial);
    const denied = { ...counted, review: { status: 'denied', count: 1 } };
    assert.equal(check('incomplete', { sources: denied }).outcome, 'blocked');
    assert.equal(
      check('incomplete', { sources: { ...counted, refine: 'denied' } })
        .outcome,
      'blocked'
    );
    assert.equal(
      check('incomplete', { sources: { ...sources, review: 'denied' } })
        .outcome,
      'blocked'
    );
    assert.equal(
      check('preview', { used: { ...used, starts: limits.starts } }).outcome,
      'limit'
    );
    assert.equal(
      check('denied', { sources: { ...sources, implement: 1 } }).outcome,
      'blocked'
    );
    const limited = check('denied', { schedule: 0 });
    assert.equal(limited.next, 'upkeep');
    assert.equal(limited.trackerDenied, true);
  });

  function bind(c: ReturnType<typeof world>, config: string) {
    const project = (cmd: string, data: object) => {
      const r = c.run(
        'printf "%s" "$data" | python3 -I "$TITUSKIRCH_PROJECT_TOOL" "$cmd"',
        {
          ...current,
          cmd,
          data: JSON.stringify(data)
        }
      );
      assert.equal(r.status, 0, r.err);
      return JSON.parse(r.out);
    };
    const { token } = project('preview', { config });
    const { state } = project('bind', { config, token, operator: true });
    return { state, project };
  }

  it('applies committed and pushed refusals and ceilings beside private settings', () => {
    const read = {
      sources: { ...sources, review: 1, implement: 1, refine: 1 }
    };
    const blocked = world({ superviseRepo: false });
    const local = (c: ReturnType<typeof world>, extra = {}) => {
      const file = c.dir + '.tkstack/config.json';
      mkdirSync(dirname(file));
      writeFileSync(
        file,
        JSON.stringify({ work: { tracker: 'github' }, ...extra })
      );
      bind(c, file);
    };
    local(blocked);
    assert.equal(blocked.probe(read, current).outcome, 'skipped');

    const c = world({ taskAllowance: 2, superviseRepo: { implement: false } });
    c.git('push', '-q', 'origin', 'dev');
    const governing = c.remote();
    c.commitConfig({
      taskAllowance: 4,
      work: { cap: 1, labels: { awaitingApproval: false } },
      superviseRepo: { review: false }
    });
    local(c, {
      taskAllowance: 8,
      work: { tracker: 'github', cap: 4 },
      superviseRepo: { review: true },
      maintainRepo: { schedule: true }
    });
    const selected = c.probe({ ...read, schedule: 0 }, current);
    assert.deepEqual(selected.sources, { implement: 1, pending: 0 });
    assert.equal(selected.limits.starts, 4);
    assert.equal(selected.stageCap, 1);
    const pushed = c.probe({ ...read, governing }, current);
    assert.equal(pushed.outcome, 'skipped');
    assert.equal(pushed.limits.starts, 2);
    const unpushed = c.git('rev-parse', 'HEAD');
    assert.equal(
      c.probe({ ...read, governing: unpushed }, current).outcome,
      'blocked'
    );
    const disabled = world({ work: false });
    local(disabled);
    assert.equal(disabled.probe(read, current).outcome, 'skipped');
  });

  it('does not wake upkeep on a step refused by the pushed schedule', () => {
    const c = world({
      work: false,
      maintainRepo: { schedule: { 'write-docs': false, 'update-deps': true } }
    });
    c.git('push', '-q', 'origin', 'dev');
    const governing = c.remote();
    c.commitConfig({
      work: false,
      maintainRepo: { schedule: { 'write-docs': true } }
    });
    assert.equal(c.probe({ schedule: 0 }).next, 'upkeep');
    assert.equal(c.probe({ schedule: 0, governing }).outcome, 'skipped');
    c.commitConfig({
      work: false,
      maintainRepo: { schedule: { 'write-docs': true, 'update-deps': true } }
    });
    const reported = (due?: string[]) =>
      c.probe({ schedule: 0, governing, due });
    assert.equal(reported().outcome, 'unknown');
    assert.equal(reported(['write-docs']).outcome, 'quiet');
    const allowed = reported(['write-docs', 'update-deps']);
    assert.equal(allowed.next, 'upkeep');
    assert.deepEqual(allowed.due, ['update-deps']);
  });

  it('reports an invalid maintenance schedule even with no queue work', () => {
    const c = world({ work: false, maintainRepo: { schedule: 'weekly' } });
    const maintenance = join(ROOT, 'skills/repo/maintain-repo');
    const check = c.run('sh "$maintenance/templates/schedule.sh" check', {
      maintenance,
      ...checkoutRuntime(maintenance)
    });
    assert.equal(check.status, 11);
    const failed = c.probe({ schedule: check.status });
    assert.equal(failed.outcome, 'unknown');
    assert.equal(failed.sources.upkeep, 'unknown');
    c.commitConfig({
      work: { tracker: 'github' },
      maintainRepo: { schedule: 'weekly' }
    });
    const independent = c.probe({
      schedule: check.status,
      sources: { ...sources, implement: 1 }
    });
    assert.equal(independent.next, 'implement');
    assert.equal(independent.sources.upkeep, 'unknown');
  });

  it('limits a second visit at the review cap without consuming another start', () => {
    const c = world({ taskAllowance: 10, work: { tracker: 'github', cap: 1 } });
    assert.equal(
      c.probe({ sources: { ...sources, review: 2 } }).next,
      'review'
    );
    const next = c.probe({
      sources: { ...sources, review: 1 },
      used: { ...used, starts: 1 },
      stageUsed: { review: 1 }
    });
    assert.equal(next.outcome, 'limit');
    assert.equal(next.limits.starts, 10);
    assert.match(next.reason, /work\.cap.*review/);
    assert.equal(next.next, null);
  });

  it('preserves the private journal and never confirms a sibling or repairs a pending selection', () => {
    const c = world();
    const folder = c.dir + '.tkstack';
    const config = join(folder, 'config.json');
    mkdirSync(folder);
    writeFileSync(
      config,
      JSON.stringify({
        work: { tracker: 'github' },
        superviseRepo: { review: false, closeAccepted: true }
      })
    );
    assert.equal(c.probe().outcome, 'blocked');
    const { state, project } = bind(c, config);
    const external = c.probe({}, current);
    assert.equal(external.outcome, 'quiet');
    assert.equal(external.sources.review, undefined);
    assert.doesNotMatch(JSON.stringify(external), /tkstack|closeAccepted/);
    const pin = state + '.selected';
    const file = join(state, 'binding.json');
    const body = readFileSync(file, 'utf8');
    const { head } = JSON.parse(readFileSync(pin, 'utf8'));
    const intent = JSON.stringify({
      head,
      after: head,
      next: JSON.parse(body)
    });
    writeFileSync(pin, intent);
    assert.equal(c.probe({}, current).outcome, 'blocked');
    assert.equal(readFileSync(file, 'utf8'), body);
    assert.equal(readFileSync(pin, 'utf8'), intent);
    // The setup owner can still finish this exact switch.
    project('resolve', {});
    assert.deepEqual(JSON.parse(readFileSync(pin, 'utf8')), { head });
  });

  it('leaves the checkout and live or orphaned owners untouched, including in standalone installs', () => {
    const c = world({
      work: { tracker: 'github' },
      verify: 'echo private-data > ran'
    });
    const standalone = join(dirname(c.dir), 'installed', 'supervise-repo');
    copyStandalone('work/supervise-repo', standalone);
    const first = c.probe();
    assert.deepEqual(c.probe({}, {}, standalone), first);
    c.commit('unrelated.md');
    assert.equal(c.probe().binding, first.binding);
    c.git('remote', 'set-url', 'origin', 'https://example.invalid/o/r');
    assert.notEqual(c.probe().destination, first.destination);
    assert.equal(c.lock('acquire', 'supervisor', 'other').status, 0);
    assert.equal(c.probe().outcome, 'skipped');
    const owner = join(
      c.dir,
      '.git/tituskirch-skills/work/supervisor.lock/owner'
    );
    const old = 'host=h\nrun=other\nrefreshed=1\n';
    writeFileSync(owner, old);
    const orphan = c.probe();
    assert.match(orphan.reason, /orphaned/);
    assert.equal(orphan.lock.owner, 'other');
    assert.ok(orphan.lock.age > 0);
    assert.equal(orphan.lock.remove, `rm -rf -- '${dirname(owner)}'`);
    assert.equal(readFileSync(owner, 'utf8'), old);
    assert.equal(c.lock('release', 'supervisor', 'other').status, 0);
    const marker = join(c.dir, 'ran');
    c.stub(
      'git',
      'case " $* " in *" fetch "*|*" pull "*) echo fetch >> ran; exit 1 ;; esac\nPATH=${PATH#*:} exec git "$@"'
    );
    writeFileSync(join(c.dir, '.gitattributes'), '*.md filter=project\n');
    c.commit('test.md');
    c.git('config', 'filter.project.clean', 'echo clean >> ran; cat');
    c.git('config', 'core.fsmonitor', 'echo monitor >> ran');
    const index = join(c.dir, '.git/index');
    const stamp = statSync(index).mtimeMs;
    writeFileSync(join(c.dir, 'test.md'), 'changed');
    const dirty = c.probe();
    assert.match(dirty.reason, /local changes/);
    assert.doesNotMatch(JSON.stringify(dirty), /private-data/);
    assert.equal(statSync(index).mtimeMs, stamp);
    assert.equal(existsSync(marker), false);
  });
});
