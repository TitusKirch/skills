// The revision of an artifact a decision was read from, run for real.
//
// `git hash-object <path>` hashes what git would commit. A clean filter that strips a notebook's
// output therefore gave a changed benchmark the revision its decision was exported at, and the
// stale answer passed.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import { ROOT } from './helpers.ts';

it('an artifact’s revision is the hash of its contents as read, whatever git filters', () => {
  const printed = (file: string, pattern: RegExp) =>
    pattern.exec(readFileSync(join(ROOT, file), 'utf8'))?.[1] ??
    assert.fail(`the artifact revision moved in ${file}`);
  const command = printed(
    'scripts/decision-block.md',
    /contents as read \(`(git hash-object [^`]*<path>)`\)/
  );
  // The config's own records are checked by the block's command, so they are exported by it.
  assert.equal(
    printed(
      'skills/meta/configure-tituskirch-skills/REFERENCE.md',
      /blob hash as read \(`(git hash-object [^`]*)`\)/
    ),
    command.replace('<path>', '.tituskirch-skills.json')
  );
  const dir = mkdtempSync(join(tmpdir(), 'decide-revision-'));
  try {
    const sh = (script: string) => {
      const done = spawnSync('sh', ['-c', script], {
        cwd: dir,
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
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
