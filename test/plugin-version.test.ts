// The Claude plugin manifest carries a version, and a set version holds users of some
// plugin sources at it until the field changes. So it is the release's version, bumped
// by release-please with the package, and this pins all three parts of that: the value
// matches today, it still matches on the tree a promotion merges, and release-please is
// told to keep it matching.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from './helpers.ts';

const json = (path: string) =>
  JSON.parse(readFileSync(join(ROOT, path), 'utf8')) as Record<string, unknown>;

test('the plugin version is the release version', () => {
  assert.equal(
    json('.claude-plugin/plugin.json').version,
    json('package.json').version
  );
});

// Equal on this branch is not yet equal on the tree a promotion produces. The release
// commit bumps both files on the release branch only, so a branch that has not had it
// merged back can agree with itself and still promote a tree holding one version from
// each side — which is the merge ref the promotion PR's required check runs on. Merge
// the two files the way git will and compare what comes out.
const release = json('.tituskirch-skills.json').release as
  | { stages?: string[]; base?: string }
  | undefined;
const releaseRef = `origin/${release?.stages?.at(-1) ?? release?.base ?? 'main'}`;
const git = (...args: string[]) =>
  spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
const fetched =
  git('rev-parse', '--verify', '--quiet', `${releaseRef}^{commit}`).status ===
  0;

/** `path` as a three-way merge of this tree with the release branch leaves it. */
function promoted(path: string): Record<string, unknown> {
  const base = git('merge-base', 'HEAD', releaseRef).stdout.trim();
  assert.ok(base, `HEAD and ${releaseRef} share no history`);
  const dir = mkdtempSync(join(tmpdir(), 'promoted-'));
  try {
    const side = (name: string, content: string) => {
      const file = join(dir, name);
      writeFileSync(file, content);
      return file;
    };
    const merged = git(
      'merge-file',
      '-p',
      side('ours', readFileSync(join(ROOT, path), 'utf8')),
      side('base', git('show', `${base}:${path}`).stdout),
      side('theirs', git('show', `${releaseRef}:${path}`).stdout)
    );
    assert.equal(
      merged.status,
      0,
      `${path} does not merge cleanly with ${releaseRef} — a promotion would stop here`
    );
    return JSON.parse(merged.stdout) as Record<string, unknown>;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test(
  'the versions still match on the tree a promotion merges',
  // Skipping is for a contributor's partial clone. In CI the release branch has to be there:
  // a run that cannot see it has not checked the one thing this test exists for, and saying
  // "skipped" there would read as a pass.
  { skip: !fetched && !process.env.CI && `${releaseRef} is not fetched here` },
  () => {
    assert.ok(
      fetched,
      `${releaseRef} is not in this checkout — CI has to fetch the whole history (fetch-depth: 0)`
    );
    assert.equal(
      promoted('.claude-plugin/plugin.json').version,
      promoted('package.json').version,
      `merging ${releaseRef} leaves the two versions apart — merge it back first`
    );
  }
);

test('release-please bumps the plugin version with the package', () => {
  const config = json('release-please-config.json') as {
    packages: Record<
      string,
      { 'extra-files'?: { path: string; jsonpath?: string }[] }
    >;
  };
  const extra = config.packages['.']?.['extra-files'] ?? [];
  assert.ok(
    extra.some(
      (f) =>
        f.path === '.claude-plugin/plugin.json' && f.jsonpath === '$.version'
    ),
    'release-please-config.json does not list .claude-plugin/plugin.json as an extra file'
  );
});

// Where Claude Code is installed, its own validator reads the manifest the way the client
// will; CI does not install it, so there the test is skipped and says so.
const claude = spawnSync('claude', ['--version'], { encoding: 'utf8' });
test(
  "Claude Code's own validator accepts the plugin",
  { skip: claude.status !== 0 && 'claude is not installed' },
  () => {
    const out = spawnSync('claude', ['plugin', 'validate', ROOT, '--strict'], {
      encoding: 'utf8',
      timeout: 60_000
    });
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.match(out.stdout + out.stderr, /Validation passed/);
  }
);
