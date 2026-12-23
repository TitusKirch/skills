// The range `review-external-pr` reads, run as printed. It was taken from FETCH_HEAD, which any
// other fetch in the checkout rewrites: the diff came out empty or held commits of the base.

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { ROOT } from './helpers.ts';

const box = mkdtempSync(join(tmpdir(), 'review-external-pr-'));
after(() => rmSync(box, { recursive: true, force: true }));

describe('another fetch in the checkout leaves the reviewed range alone', () => {
  const [snapshot, reads] =
    readFileSync(
      join(ROOT, 'skills/repo/review-external-pr/REFERENCE.md'),
      'utf8'
    )
      .split('## The snapshot')[1]
      ?.split('```bash\n')
      .slice(1)
      .map((block) => block.split('```')[0]) ?? [];
  const seed = join(box, 'seed');
  const origin = join(box, 'origin.git');
  const dir = join(box, 'clone');
  const git = (cwd: string, ...args: string[]) =>
    execFileSync(
      'git',
      ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args],
      { cwd, encoding: 'utf8' }
    ).trim();
  const commit = (branch: string, from: string, file: string) => {
    git(seed, 'switch', '-q', '-C', branch, from);
    writeFileSync(join(seed, file), `${file}\n`);
    git(seed, 'add', '-A');
    git(seed, 'commit', '-q', '-m', file);
    return git(seed, 'rev-parse', 'HEAD');
  };
  git(box, 'init', '-q', '-b', 'main', seed);
  git(seed, 'commit', '-q', '--allow-empty', '-m', 'start');
  commit('dev', 'main', 'on-dev.md');
  const sha = commit('feature', 'dev', 'changed.md');
  git(box, 'clone', '-q', '--bare', seed, origin);
  git(origin, 'update-ref', 'refs/pull/7/head', sha);
  git(box, 'clone', '-q', origin, dir);

  /** The files of the request, with `between` run after the base was fetched. */
  const files = (between: string, base = 'dev') => {
    assert.match(snapshot ?? '', /^mb=/m);
    const stat = reads?.match(/^git diff .*--stat.*$/m)?.[0];
    assert.ok(stat);
    const script = `${snapshot?.replace(/^mb=/m, `${between}\nmb=`)}\n${stat}`;
    return spawnSync('sh', ['-c', script], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, n: '7', sha, base }
    });
  };

  for (const other of ['feature', 'main'])
    it(`a fetch of ${other}`, () => {
      const done = files(`git fetch -q origin ${other}`);
      assert.equal(done.status, 0, done.stderr);
      assert.match(done.stdout, /^ changed\.md +\|.*\n 1 file changed/);
    });

  it('and a base that cannot be fetched gives no range', () => {
    const done = files('', 'gone');
    assert.notEqual(done.status, 0);
    assert.equal(done.stdout, '');
  });
});
