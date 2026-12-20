import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { ROOT } from './helpers.ts';

const workflow = readFileSync(join(ROOT, '.github/workflows/site.yml'), 'utf8');

function siteHistory(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'site-workflow-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const commit = (...paths: string[]) => {
    for (const path of paths) {
      const target = join(root, path);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, `${git('rev-parse', '--short', 'HEAD')}\n`);
    }
    git('add', '--', ...paths);
    git('commit', '-qm', paths.join(', '));
    return git('rev-parse', 'HEAD');
  };

  git('init', '-qb', 'base');
  git('config', 'user.name', 'Site Workflow Test');
  git('config', 'user.email', 'test@example.invalid');
  git('commit', '-qm', 'Initial commit', '--allow-empty');
  const base = commit('apps/www/index.vue', 'docs/guide.md');
  git('checkout', '-qb', 'topic');

  // Capture the release-line generator invocation in place of building Nuxt.
  const bin = join(root, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'pnpm'), '#!/bin/sh\nprintf "pnpm %s\n" "$*"\n', {
    mode: 0o755
  });

  const buildsReleaseLines = (baseSha: string, headSha: string) => {
    const step =
      /^      - name: Check the release lines\n((?: {8,}.*\n)+)/m.exec(
        workflow
      )?.[1];
    const run = /^ {8}run: (.*)\n((?: {10,}.*\n)*)/m.exec(step ?? '');
    assert.ok(run, 'The release-line check has a run script');
    const script = run[1] === '|' ? run[2] : run[1];
    assert.ok(script);
    const result = spawnSync('bash', ['-e', '-o', 'pipefail', '-c', script], {
      cwd: join(root, 'apps/www'),
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH ?? ''}`,
        PR_BASE_SHA: baseSha,
        PR_HEAD_SHA: headSha
      }
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.split('\n').includes('pnpm generate');
  };

  return { base, git, commit, buildsReleaseLines };
}

test('a docs-only PR skips the release lines even when the base changed the site app', (t) => {
  const history = siteHistory(t);
  const head = history.commit('docs/guide.md');
  history.git('checkout', '-q', 'base');
  const base = history.commit('apps/www/index.vue');
  assert.equal(history.buildsReleaseLines(base, head), false);
});

test('a site app change still builds the release lines after a docs-only push', (t) => {
  const history = siteHistory(t);
  history.commit('apps/www/index.vue');
  const head = history.commit('docs/guide.md');
  assert.equal(history.buildsReleaseLines(history.base, head), true);
});

test('a change to the Site workflow alongside docs builds the release lines', (t) => {
  const history = siteHistory(t);
  const head = history.commit('.github/workflows/site.yml', 'docs/guide.md');
  assert.equal(history.buildsReleaseLines(history.base, head), true);
});

test('the release lines build when the PR diff is unavailable', (t) => {
  const history = siteHistory(t);
  const head = history.commit('docs/guide.md');
  assert.equal(history.buildsReleaseLines('0'.repeat(40), head), true);
  assert.equal(history.buildsReleaseLines(history.base, ''), true);
});
