// The recipes `supervise-repo` prints, run as printed: the push of the upkeep commits behind a
// shared branch's gate lock, and what decides whether an accepted issue is closed. Both act
// outside the machine, so what is pinned here is mostly when they do not.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { checkoutRuntime, forgeIdentity, ROOT } from './helpers.ts';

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
function checkout() {
  const root = mkdtempSync(join(tmpdir(), 'supervise-repo-'));
  dirs.push(root);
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
      env: { ...env, ...checkoutRuntime(SKILL), skill: SKILL, ...vars }
    });
    return { status: r.status, out: r.stdout.trim(), err: r.stderr.trim() };
  };
  const remote = () => at(join(root, 'origin.git'), 'rev-parse', 'dev');
  const task = (...args: string[]) => {
    const r = spawnSync(
      'sh',
      [join(SKILL, 'templates/work-loop.sh'), 'task', ...args],
      {
        cwd: dir,
        encoding: 'utf8',
        env: { ...env, ...checkoutRuntime(SKILL) }
      }
    );
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  return { dir, git, commit, landElsewhere, lock, stub, run, remote, task };
}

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

type Stage = 'review' | 'implement' | 'refine';
type Candidate = {
  ref: string;
  stage: Stage;
  slots?: 2;
  wait?: { reason: string; until: string };
};
type Attempt = {
  ref: string;
  state: 'starting' | 'live' | 'unresolved' | 'ended';
  slots?: 2;
};

describe('concurrent queue dispatch', () => {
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
    cap = 9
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
          provider: signal(5)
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
      wakeAt: number | null;
      waiting: { ref: string; reason: string; until: string }[];
    };
  }

  it('starts review from an early handoff and measures delivery against serial drains', (t) => {
    const world = checkout();
    const duration = { slow: 30, fast: 5, sibling: 7, brief: 8 };

    function replay(cpu: number) {
      let now = 0;
      let drain: Stage | undefined;
      let handoff = -1;
      let firstReview = -1;
      let fastReview = -1;
      let overlap = false;
      let refinementOverlap = false;
      const ready: Candidate[] = [slow, fast, dependency, sibling, refine];
      const live: { candidate: Candidate; end: number }[] = [];
      const finished: string[] = [];
      const starts: string[] = [];

      for (;;) {
        const serialReady =
          drain && ready.filter(({ stage }) => stage === drain);
        const candidates =
          cpu === 1 && serialReady?.length ? serialReady : ready;
        const { start } = choose(
          world,
          candidates,
          live.map(({ candidate }) => ({ ref: candidate.ref, state: 'live' })),
          cpu
        );
        if (start) {
          const index = ready.findIndex(({ ref }) => ref === start);
          const [candidate] = ready.splice(index, 1);
          assert.ok(candidate);
          drain = candidate.stage;
          starts.push(`${drain}:${start}`);
          const slowIsLive = live.some(
            ({ candidate }) => candidate.ref === slow.ref
          );
          if (drain === 'review') {
            if (firstReview === -1) firstReview = now;
            if (start === fast.ref) {
              fastReview = now;
              overlap = slowIsLive;
            }
          }
          if (drain === 'refine') refinementOverlap = slowIsLive;
          live.push({
            candidate,
            end:
              now +
              (drain === 'review'
                ? 6
                : duration[start as keyof typeof duration])
          });
          continue;
        }
        if (live.length === 0) {
          if (candidates !== ready) {
            drain = undefined;
            continue;
          }
          break;
        }
        now = Math.min(...live.map(({ end }) => end));
        for (const { candidate, end } of live.filter(
          ({ end }) => end === now
        )) {
          live.splice(
            live.findIndex(
              (entry) => entry.candidate === candidate && entry.end === end
            ),
            1
          );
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
      firstReview: 42,
      handoffDelay: 13,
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
    assert.equal(choose(world, [pair, slow], [], undefined).start, slow.ref);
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
      made: made.join('\n'),
      ...vars
    });

  it('pushes the commits of the pass and gives the lock back', () => {
    const c = checkout();
    const made = [c.commit('a.md'), c.commit('b.md')];
    const r = push(c, made);
    assert.equal(r.status, 0, r.out + r.err);
    assert.match(r.out, /^pushed/m);
    assert.equal(c.remote(), made[1]);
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

  it('keeps them local when the remote refuses the push, and never forces it', () => {
    const c = checkout();
    const theirs = c.landElsewhere();
    const mine = c.commit('a.md');
    staysLocal(c, push(c, [mine]), /^local: .*refused/m);
    assert.equal(c.remote(), theirs);
    assert.equal(c.git('rev-parse', 'dev'), mine);
  });

  it('keeps them local where work.branch does not name the base', () => {
    for (const branch of ['worktree', 'branch:next', '']) {
      const c = checkout();
      const before = c.remote();
      staysLocal(c, push(c, [c.commit('a.md')], { branch }), /^local: /m);
      assert.equal(c.remote(), before, branch);
    }
  });

  it('pushes nothing where a commit the pass did not make would go along', () => {
    const c = checkout();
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
    const c = checkout();
    const before = c.remote();
    const store = c.commit('.agents/issues/0001-x.md');
    const r = push(c, [c.commit('a.md')]);
    staysLocal(c, r, new RegExp(`^local: .*${store}`, 'm'));
    assert.equal(c.remote(), before);
  });

  it('publishes the last upkeep commit, never a commit that came after its gate', () => {
    const c = checkout();
    const made = [c.commit('a.md'), c.commit('b.md')];
    const later = c.commit('.agents/issues/0001-x.md');
    const r = push(c, made);
    assert.equal(r.status, 0, r.out + r.err);
    assert.equal(c.remote(), made[1]);
    assert.equal(c.git('rev-parse', 'dev'), later);
  });

  it('waits behind a review’s gate and pushes once it is released', () => {
    const c = checkout();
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
    const c = checkout();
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

  it('says there is nothing to push when the base is not ahead', () => {
    const c = checkout();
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
    assert.equal(wait(c).status, 0);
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
