import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ROOT } from './helpers.ts';

test('group path planning compares the event base to the exact candidate', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'merge-group-paths-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=fixture@example.test',
        '-c',
        'commit.gpgsign=false',
        ...args
      ],
      { cwd: dir, encoding: 'utf8' }
    ).trim();
  git('init', '-q', '-b', 'dev');
  git('commit', '-qm', 'Base', '--allow-empty');
  const base = git('rev-parse', 'HEAD');
  writeFileSync(join(dir, 'first'), 'A scoped change');
  git('add', 'first');
  git('commit', '-qm', 'First candidate');
  const first = git('rev-parse', 'HEAD');
  writeFileSync(join(dir, 'second'), 'An unrelated change');
  git('add', 'second');
  git('commit', '-qm', 'Second candidate');
  const head = git('rev-parse', 'HEAD');
  const plan = (path: string, groupHead = head) =>
    spawnSync('bash', [join(ROOT, 'scripts/merge-group-paths.sh'), path], {
      cwd: dir,
      encoding: 'utf8',
      env: {
        ...process.env,
        GROUP_BASE: base,
        GROUP_HEAD: groupHead,
        GITHUB_SHA: groupHead,
        GITHUB_OUTPUT: join(dir, 'output')
      }
    });
  const scoped = plan('first');
  assert.equal(scoped.status, 0, scoped.stderr);
  assert.match(scoped.stdout, /applicable=true/);
  const unscoped = plan('absent');
  assert.equal(unscoped.status, 0, unscoped.stderr);
  assert.match(unscoped.stdout, /applicable=false/);
  assert.notEqual(plan('first', first).status, 0);
});

const groupWorkflow = readFileSync(
  join(ROOT, '.github', 'workflows', 'ci-merge-group.yml'),
  'utf8'
);

for (const name of ['skills-conformance', 'opencode-compatibility', 'site']) {
  test(`${name} uses the PR path scope on the group base-to-head diff`, () => {
    const workflow = readFileSync(
      join(ROOT, '.github', 'workflows', `${name}.yml`),
      'utf8'
    );
    const prPaths = /^ {4}paths:(?: &paths)?\n((?: {6}- .+\n)+)/m.exec(
      workflow
    )?.[1];
    const groupPaths =
      /^ {10}bash scripts\/merge-group-paths\.sh\n((?: {10}\S.+\n)+)/m.exec(
        workflow
      )?.[1];
    assert.ok(prPaths && groupPaths);
    const paths = (lines: string) =>
      lines
        .trim()
        .split('\n')
        .map((line) =>
          line
            .trim()
            .replace(/^- /, '')
            .replace(/^'|'$/g, '')
            .replace(/^:\(glob\)/, '')
        );
    assert.deepEqual(paths(groupPaths), paths(prPaths));
    assert.match(
      workflow,
      /GROUP_BASE: \$\{\{ github\.event\.merge_group\.base_sha \}\}/
    );
    assert.match(
      workflow,
      /GROUP_HEAD: \$\{\{ github\.event\.merge_group\.head_sha \}\}/
    );
    assert.match(workflow, /^ {2}workflow_call:/m);
    assert.ok(
      groupWorkflow.includes(`uses: ./.github/workflows/${name}.yml`),
      `${name} must be called by the group gate`
    );
  });
}
