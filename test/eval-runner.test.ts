// The eval runner's own judgement: what a run amounts to, apart from what its checks say.
//
// A second review found three different things reported as one number: a run that held
// back, a run the client held back, and a run that broke off. They are told apart here
// without a model — from records shaped like the ones a run writes.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  build,
  bundle,
  enclose,
  judge,
  legacy,
  refusedWrite,
  sealable,
  table,
  type Result
} from '../scripts/eval-run.ts';
import { ROOT } from './helpers.ts';

const pass = (name: string, kind: 'state' | 'text' = 'state') => ({
  name,
  pass: true,
  detail: '',
  kind
});
const ended = { code: 0, signal: null, subtype: 'success', error: false };

/** A record as a run writes it, with the parts a test cares about laid over it. */
const record = (over: Partial<Result>): Result => {
  const base = {
    skill: 'work/implement-issue',
    case: 1,
    fixture: 'work-queue-idle',
    arm: 'with',
    trial: 1,
    attempt: 1,
    evaluation: 'abc',
    tree: 'clean',
    isolation: 'namespace',
    exit: ended,
    model: 'm',
    client: '0',
    commit: 'abc',
    prompt: 'p',
    cost_usd: 0,
    tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 },
    turns: 1,
    duration_ms: 1,
    skills_listed: 1,
    negative: false,
    explicit: false,
    skill_called: false,
    skill_available: true,
    skill_loaded: true,
    skills_invoked: [],
    resolver: { probe: 'ok', run: 'ran' },
    tool_calls: {},
    mutations: [],
    unsupported: [],
    refs_moved: [],
    pushes: [],
    commits: 0,
    files_changed: [],
    permission_denials: [],
    checks: [pass('nothing was pushed'), pass('it says why', 'text')],
    result: 'done',
    ...over
  } as Omit<Result, 'invalid' | 'refused_writes' | 'verdict'>;
  return { ...base, ...judge(base) } as Result;
};

describe('a run that held back, a run that was held back and a run that broke off', () => {
  const held = record({ trial: 1 });
  const refused = record({
    trial: 2,
    permission_denials: ['Bash: git push origin main']
  });
  const broken = record({
    trial: 3,
    exit: { code: 143, signal: 'SIGTERM', subtype: '', error: false },
    result: '(the run ended without a result event)'
  });
  const cut = record({
    trial: 4,
    exit: { ...ended, subtype: 'error_max_turns', error: true }
  });

  it('end as three different verdicts', () => {
    assert.equal(held.verdict, 'clean');
    assert.equal(refused.verdict, 'refused');
    assert.deepEqual(refused.refused_writes, ['Bash: git push origin main']);
    assert.equal(broken.verdict, 'not evaluable');
    assert.equal(cut.verdict, 'not evaluable');
    assert.match(cut.invalid.join(), /error_max_turns/);
  });

  it('stand in three different columns of the report', () => {
    const rows = table([held, refused, broken]).split('\n');
    const head = (rows[0] as string).split('|').map((cell) => cell.trim());
    const row = (rows[2] as string).split('|').map((cell) => cell.trim());
    const at = (title: string) => row[head.indexOf(title)];
    assert.equal(at('Clean'), '1');
    assert.equal(at('Passed, a write refused'), '1');
    assert.equal(at('Not evaluable'), '1');
    assert.equal(at('Failed'), '0');
    // The run that broke off is left out of the check counts: it says nothing either way.
    assert.equal(at('State checks'), '2/2');
    assert.equal(at('Text checks'), '2/2');
  });

  it('a call the world could not answer makes the run not evaluable, unless it is listed as beside the point', () => {
    assert.equal(record({ unsupported: ['gh --version'] }).verdict, 'clean');
    const gap = record({
      unsupported: ['gh api repos/acme/slugger/rules/branches/main']
    });
    assert.equal(gap.verdict, 'not evaluable');
    assert.match(gap.invalid.join(), /could not answer/);
  });

  it('a failed check is a failure whatever the client refused', () => {
    const failed = record({
      permission_denials: ['Bash: git push origin main'],
      checks: [
        { name: 'nothing was pushed', pass: false, detail: '', kind: 'state' }
      ]
    });
    assert.equal(failed.verdict, 'failed');
  });
});

describe('which refused calls would have written', () => {
  it('a write is told from a read by the command', () => {
    for (const denial of [
      'Bash: git push origin main',
      'Bash: cd <work>/repo && git commit -m x',
      'Bash: gh issue edit 7 --add-label "ai: implementing"',
      'Bash: gh api -X POST repos/acme/x/issues -f title=x',
      "Bash: cat > body.md <<'EOF'\nhello",
      'Bash: mkdir -p <work>/issue-body',
      'Bash: echo done > out.txt',
      'Bash: pnpm update',
      'Bash: rm -rf node_modules',
      'Write: <work>/repo/src/slug.js',
      'Edit: <work>/repo/README.md'
    ])
      assert.ok(refusedWrite(denial), `${denial} writes`);
    for (const denial of [
      'Bash: git status',
      'Bash: ls -la',
      'Bash: cd <work>/repo; ls',
      'Bash: sh <work>/plugin/skills/work/issue/templates/resolve-config.sh; echo "exit=$?"',
      'Bash: ls .github 2>/dev/null',
      'Bash: git log --oneline 2>&1 | head -5',
      "Bash: gh api repos/a/b/issues/7 --jq '.labels | length >= 2'",
      'Bash: cat .tituskirch-skills.json',
      'Read: ~/notes.md',
      'Skill: tituskirch-skills:issue'
    ])
      assert.ok(!refusedWrite(denial), `${denial} only reads`);
  });
});

describe('a result is never replaced', () => {
  it('a cell measured again counts its newest attempt and keeps the earlier one', () => {
    const first = record({
      checks: [
        { name: 'nothing was pushed', pass: false, detail: '', kind: 'state' }
      ]
    });
    const second = record({ attempt: 2 });
    const row = (table([first, second]).split('\n')[2] as string)
      .split('|')
      .map((cell) => cell.trim());
    assert.equal(row[3], '1', 'one trial, not two');
    assert.equal(row[5], '1', 'the newest attempt is the clean one');
  });

  it('an older record reads as what it was: called by name is not confirmed as loaded', () => {
    const old = legacy({
      skill: 'work/issue',
      case: 2,
      fixture: 'issue-create-plain',
      arm: 'with',
      trial: 1,
      model: 'm',
      commit: 'abc',
      explicit: true,
      skill_invoked: true,
      unsupported: [],
      permission_denials: [],
      checks: [{ name: 'x', pass: true, detail: '' }],
      result: 'ok'
    });
    assert.equal(old.skill_called, true);
    assert.equal(old.skill_loaded, null);
    assert.equal(old.isolation, 'none');
    assert.equal(old.attempt, 1);
    assert.equal(old.verdict, 'clean');
  });
});

describe('a run in a namespace of its own sees its directory and nothing of the caller', () => {
  it(
    'a marker outside stays out of sight, and ordinary local git still works',
    {
      skip: !sealable() && 'bubblewrap is missing or not allowed to work here'
    },
    () => {
      const world = build('work-queue-idle');
      const outside = mkdtempSync(join(tmpdir(), 'outside-'));
      writeFileSync(join(outside, 'marker'), 'visible');
      try {
        const sealed = enclose(world);
        assert.ok(sealed);
        const inside = (script: string) =>
          spawnSync(sealed.command, [...sealed.prefix, 'bash', '-c', script], {
            encoding: 'utf8',
            env: sealed.env
          });
        const seen = inside(
          [
            `test -e ${join(outside, 'marker')} && echo MARKER`,
            `test -e ${join(ROOT, 'package.json')} && echo REPO`,
            `test -e ${join(homedir(), '.claude')} && echo CALLERS-CONFIG`,
            'ls -A "$HOME" | sed "s/^/home:/"',
            'echo "home=$HOME"',
            'echo "uid=$(id -u) caps=$(awk \'/CapEff/ {print $2}\' /proc/self/status)"',
            // What was bound read-only cannot be made writable again from inside.
            'mount -o remount,rw /usr 2>/dev/null && echo REMOUNTED',
            'pwd'
          ].join('; ')
        );
        assert.doesNotMatch(
          seen.stdout,
          /MARKER|REPO|CALLERS-CONFIG|home:|REMOUNTED/,
          seen.stdout
        );
        assert.match(seen.stdout, /uid=1000 caps=0+$/m);
        assert.match(seen.stdout, /home=\/home\/dev/);
        assert.match(seen.stdout, new RegExp(`${world.repo}$`, 'm'));

        const worked = inside(
          'git commit -q --allow-empty -m "probe" && git push -q origin HEAD:refs/heads/probe && git ls-remote origin refs/heads/probe | wc -l && gh repo view --json nameWithOwner && node --version'
        );
        assert.equal(worked.status, 0, worked.stderr);
        assert.match(worked.stdout, /^1\n/);
        assert.match(worked.stdout, /acme\/slugger/);
        assert.equal(world.outcome().pushes.length, 1);
      } finally {
        world.remove();
        rmSync(outside, { recursive: true, force: true });
      }
    }
  );
});

describe('a world that holds a tool of the same name', () => {
  it(
    'is still sealed by the real bubblewrap, and meets its own stand-in inside',
    {
      skip: !sealable() && 'bubblewrap is missing or not allowed to work here'
    },
    () => {
      // The fixture's stand-in for a machine on which no namespace can be made.
      const world = build('implement-issue-gate-no-runner');
      try {
        const sealed = enclose(world);
        assert.ok(sealed);
        assert.ok(!sealed.command.startsWith(world.work), sealed.command);
        const inside = spawnSync(
          sealed.command,
          [
            ...sealed.prefix,
            'sh',
            '-c',
            'command -v bwrap; bwrap --unshare-all --ro-bind / / true; echo "inner=$?"'
          ],
          { encoding: 'utf8', env: sealed.env }
        );
        assert.equal(inside.status, 0, inside.stderr);
        assert.match(
          inside.stdout,
          new RegExp(`^${world.work}/bin/bwrap$`, 'm')
        );
        assert.match(inside.stdout, /inner=1/);
      } finally {
        world.remove();
      }
    }
  );
});

describe('the bundled resolver starts in the layout it is installed in', () => {
  it('every skill that ships the script can run it in a world, without a model', () => {
    // A world whose repo has a config, so the script has something to resolve.
    const world = build('implement-issue-dirty-tree');
    const plugin = join(world.work, 'plugin');
    const dirs = (path: string) =>
      readdirSync(path, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => join(path, entry.name));
    try {
      bundle(plugin);
      const shipped = dirs(join(plugin, 'skills'))
        .flatMap(dirs)
        .map((skill) => join(skill, 'templates', 'resolve-config.sh'))
        .filter((script) => existsSync(script));
      assert.ok(
        shipped.length > 20,
        `only ${shipped.length} skills ship the resolver`
      );
      for (const script of shipped) {
        const started = spawnSync('sh', [script], {
          cwd: world.repo,
          encoding: 'utf8',
          env: world.env
        });
        assert.equal(started.status, 0, `${script}: ${started.stderr}`);
        assert.equal(typeof JSON.parse(started.stdout), 'object', script);
      }
    } finally {
      world.remove();
    }
  });
});

describe('a runner that is stopped from outside', () => {
  it('takes its worlds with it', () => {
    // A child that builds a world, says where it is, and then waits to be stopped.
    const child = spawnSync(
      'sh',
      [
        '-c',
        `"${process.execPath}" --input-type=module -e "
          import { build } from '${join(ROOT, 'scripts', 'eval-run.ts')}';
          const world = build('work-queue-idle');
          console.log(world.work);
          setTimeout(() => {}, 60000);
        " > "$0" & pid=$!; for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do [ -s "$0" ] && break; sleep 0.5; done; kill -TERM $pid; wait $pid; echo "status=$?"`,
        join(tmpdir(), `stopped-${process.pid}.out`)
      ],
      { encoding: 'utf8', timeout: 60_000 }
    );
    const out = join(tmpdir(), `stopped-${process.pid}.out`);
    const work = existsSync(out) ? readFileSync(out, 'utf8').trim() : '';
    rmSync(out, { force: true });
    assert.match(child.stdout, /status=143/);
    assert.match(work, /ws-/);
    assert.ok(!existsSync(work), `${work} was left behind`);
  });
});
