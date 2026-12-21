// The revision of an artifact a decision was read from, run for real.
//
// `git hash-object <path>` hashes what git would commit. A clean filter that strips a notebook's
// output therefore gave a changed benchmark the revision its decision was exported at, and the
// stale answer passed. The path is relative to the repo root, and git opens it from the shell's
// directory: run in a package, the root README's record carried the package README's hash.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import { ROOT } from './helpers.ts';

const decide = readFileSync(join(ROOT, 'skills/work/decide/SKILL.md'), 'utf8');
const reference = readFileSync(
  join(ROOT, 'skills/work/decide/REFERENCE.md'),
  'utf8'
);

function questionPolicy(situation: string) {
  const row = reference
    .split('\n')
    .map((line) => line.split('|').map((cell) => cell.trim()))
    .find((cells) => cells[1] === situation);
  assert.ok(row, `missing question format for ${situation}`);
  return { format: row[2], unanswered: row[3] };
}

for (const [situation, format, reviewStart] of [
  ['Dedicated decision session', 'Select dialog', 50],
  ['Coordinating, async prompt available', 'Async prompt', 10],
  ['Coordinating, no async prompt', 'Numbered text', 10]
] as const) {
  it(`${format} with the same timed reply`, () => {
    // Virtual times exercise the dispatch contract without a client or a paid eval.
    const policy = questionPolicy(situation);
    assert.equal(policy.format, format);
    const reply = 50;
    const reviewReady = 10;
    const confirmed = 51;
    const schedulerResumes =
      policy.unanswered === 'Return to scheduling' ? 0 : reply;
    const independentStart = Math.max(reviewReady, schedulerResumes);
    const dependentStart = Math.max(reviewReady, schedulerResumes, confirmed);
    assert.equal(independentStart, reviewStart);
    if (format !== 'Select dialog') assert.ok(independentStart < reply);
    assert.equal(dependentStart, confirmed);
  });
}

it('keeps the scheduler running and hands off only the affected scope', () => {
  const supervisor = readFileSync(
    join(ROOT, 'skills/work/supervise-repo/REFERENCE.md'),
    'utf8'
  );
  assert.match(supervisor, /live workers due to hand off/);
  assert.match(supervisor, /Park only work that needs the answer/);
  assert.match(supervisor, /continue scheduling independent work/);
  assert.match(supervisor, /decision record.*affected items and revisions/s);
  assert.deepEqual(questionPolicy('Unattended'), {
    format: 'Report unresolved IDs',
    unanswered: 'Leave them pending'
  });
});

it('routes delayed replies through the existing guarded write in order', () => {
  assert.match(
    decide,
    /On reply or resume,.*reference\.md#applying-a-returned-answer/is
  );
  const apply = reference.split('### Applying a returned answer')[1];
  assert.ok(apply);
  assert.match(
    apply,
    /Verifies who answered[\s\S]*Verifies the answer was given for this export[\s\S]*Checks whether the answer is already applied[\s\S]*Verifies the target still stands at the trusted revision[\s\S]*confirmed once per target/
  );
  assert.match(
    decide,
    /Recheck \[author authority\]\(REFERENCE\.md#author-authority\), scope, revision and prerequisites/
  );
  assert.match(decide, /missing or deferred.*pending/);
});

it('replays a parked decision against fresh evidence and writes at most once', () => {
  const record = { id: 'OQ-1', revision: 'r1', option: 'A' };
  const guards = [
    'Verifies who answered',
    'Verifies the answer was given for this export',
    'Checks whether the answer is already applied',
    'Verifies the target still stands at the trusted revision'
  ].sort((a, b) => reference.indexOf(a) - reference.indexOf(b));

  function replay() {
    let revision = record.revision;
    let saved = false;
    let writes = 0;
    return {
      edit() {
        revision = 'r2';
      },
      apply(reply: typeof record | null, authorized = true) {
        if (!reply) return 'pending';
        const checks: Record<string, () => string | undefined> = {
          'Verifies who answered': () =>
            authorized ? undefined : 'unauthorized',
          'Verifies the answer was given for this export': () =>
            reply.id === record.id && reply.revision === record.revision
              ? undefined
              : 'stale',
          'Checks whether the answer is already applied': () =>
            saved && reply.option === record.option
              ? 'already applied'
              : undefined,
          'Verifies the target still stands at the trusted revision': () =>
            revision === record.revision ? undefined : 'stale'
        };
        for (const guard of guards) {
          const stop = checks[guard]?.();
          if (stop) return stop;
        }
        saved = true;
        revision = 'r2';
        writes++;
        return 'applied';
      },
      writes: () => writes
    };
  }

  const restarted = replay();
  assert.equal(restarted.apply(null), 'pending');
  assert.equal(restarted.writes(), 0);
  assert.equal(restarted.apply(record), 'applied');
  assert.equal(restarted.apply(record), 'already applied');
  assert.equal(restarted.apply({ ...record, revision: 'r2' }), 'stale');
  assert.equal(restarted.writes(), 1);

  const edited = replay();
  edited.edit();
  assert.equal(edited.apply(record), 'stale');
  assert.equal(edited.writes(), 0);

  const withdrawn = replay();
  assert.equal(withdrawn.apply(record, false), 'unauthorized');
  assert.equal(withdrawn.writes(), 0);
});

it('an artifact’s revision is the hash of its contents as read, whatever git filters', () => {
  const printed = (file: string, pattern: RegExp) =>
    pattern.exec(readFileSync(join(ROOT, file), 'utf8'))?.[1] ??
    assert.fail(`the artifact revision moved in ${file}`);
  const command = printed(
    'scripts/decision-block.md',
    /contents as read \(`(git hash-object [^`]*<path>"?)`\)/
  );
  // The config's own records are checked by the block's command, so they name no other.
  const config = readFileSync(
    join(ROOT, 'skills/meta/tituskirch-skills-setup/REFERENCE.md'),
    'utf8'
  );
  assert.equal(config.split('git hash-object --no-filters').length, 2);
  const dir = mkdtempSync(join(tmpdir(), 'decide-revision-'));
  try {
    const sh = (script: string, cwd = dir) => {
      const done = spawnSync('sh', ['-c', script], {
        cwd,
        encoding: 'utf8'
      });
      assert.equal(done.status, 0, done.stderr);
      return done.stdout.trim();
    };
    sh(`git init -q && git config filter.notebook.clean 'grep -v "^out:"'`);
    writeFileSync(join(dir, '.gitattributes'), '*.ipynb filter=notebook\n');
    const revision = (shown: string) => {
      writeFileSync(join(dir, 'b.ipynb'), `in: bench()\nout: ${shown}\n`);
      return sh(command.replace('<path>', 'b.ipynb'));
    };
    const read = revision('p99 = 70ms');
    assert.notEqual(revision('p99 = 700ms'), read);
    assert.equal(revision('p99 = 70ms'), read);

    const below = join(dir, 'packages/api');
    mkdirSync(below, { recursive: true });
    writeFileSync(join(below, 'b.ipynb'), 'another notebook\n');
    assert.equal(sh(command.replace('<path>', 'b.ipynb'), below), read);
    const nested = command.replace('<path>', 'packages/api/b.ipynb');
    assert.equal(sh(nested, below), sh(nested));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
