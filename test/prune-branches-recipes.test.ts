// The recipe that ties a merged request to a commit, run as printed.
//
// `prune-branches` matched merged requests to branches by NAME. A name is not a commit: a
// fix pushed onto the branch after its squash merge sat under a name the forge still
// reported as merged, in the set a plain yes deletes — the only copy of that fix. The
// request's head is what merged; this holds the comparison to the cases that differ.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { ROOT } from './helpers.ts';

const reference = readFileSync(
  join(ROOT, 'skills/repo/prune-branches/REFERENCE.md'),
  'utf8'
);
const from = reference.indexOf('# merged-head:begin');
const to = reference.indexOf('# merged-head:end');
assert.ok(from !== -1 && to > from, 'the merged-head recipe lost its markers');
const recipe = reference.slice(from, to);

const dir = mkdtempSync(join(tmpdir(), 'merged-head-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const git = (...args: string[]) =>
  spawnSync('git', args, { cwd: dir, encoding: 'utf8' }).stdout.trim();
const commit = (file: string, message: string) => {
  writeFileSync(join(dir, file), `${message}\n`);
  git('add', '-A');
  git('commit', '-q', '-m', message);
  return git('rev-parse', 'HEAD');
};
git('init', '-q', '-b', 'main');
git('config', 'user.name', 't');
git('config', 'user.email', 't@example.invalid');
git('config', 'commit.gpgsign', 'false');
commit('a.txt', 'chore: initial');
git('switch', '-q', '-c', 'feat/x');
const first = commit('x.txt', 'feat: start x');
const merged = commit('x.txt', 'feat: finish x');
git('branch', 'older', first);
git('branch', 'at-merge', merged);
commit('x.txt', 'fix: one more thing, after the merge');

const verdict = (ref: string, head: string) =>
  spawnSync('sh', ['-c', recipe], {
    cwd: dir,
    encoding: 'utf8',
    env: { ...process.env, ref, merged_head: head }
  }).stdout.trim();

describe('a merged request covers the head it merged', () => {
  it('a branch still at that head is merged', () => {
    assert.match(
      verdict('refs/heads/at-merge', merged),
      /^merged: the tip is the head/
    );
  });

  it('an older copy of the branch is merged too: all of it went in', () => {
    assert.match(
      verdict('refs/heads/older', merged),
      /^merged: the tip is an earlier state/
    );
  });

  it('a branch with a commit after the merge is not covered', () => {
    const said = verdict('refs/heads/feat/x', merged);
    assert.match(said, /^moved: /);
    assert.ok(
      said.includes(merged) && said.includes(git('rev-parse', 'feat/x'))
    );
  });

  it('a merged head this clone does not have proves nothing', () => {
    assert.match(
      verdict('refs/heads/feat/x', '0'.repeat(39) + '1'),
      /^moved: /
    );
  });

  it('without a request, or without the branch, there is no testimony', () => {
    assert.equal(verdict('refs/heads/feat/x', ''), 'no testimony');
    assert.equal(verdict('refs/heads/gone', merged), 'no testimony');
  });

  it('both forges read the head with the list', () => {
    assert.match(
      reference,
      /--json number,state,mergedAt,headRefName,headRefOid,isCrossRepository/
    );
    assert.match(reference, /headRefOid: \.sha/);
  });
});
