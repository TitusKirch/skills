// What `address-review` says about its gate.
//
// The step checks an edit no commit holds yet, and sent the reader to the shared example, which
// runs the gate on `--commit "$sha"`: the state before the fix. What the runner takes with
// `--tree` and with `--commit` is pinned in verify-run.test.ts.

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { ROOT, checkoutRuntime } from './helpers.ts';

const skill = join(ROOT, 'skills/repo/address-review');

const read = (file: string) => readFileSync(join(skill, file), 'utf8');

describe('the gate before the commit checks the edited working tree', () => {
  it('the step that applies a change names --tree and the versions the tree pins', () => {
    const step = read('SKILL.md')
      .split('\n')
      .find((line) => line.startsWith('- **Changes** — apply them'));
    assert.ok(step, 'the step is gone');
    const gate = step.slice(0, step.indexOf('**Red or unavailable'));
    assert.match(gate, /`--tree` in place of the example's `--commit "\$sha"`/);
    assert.match(gate, /versions as the files in the tree pin them/);
  });

  it('the example has the option the step replaces', () => {
    assert.ok(
      read('REFERENCE.md').includes('verify-run.sh" --commit "$sha" \\')
    );
  });

  it('the config table says the same', () => {
    assert.match(
      read('REFERENCE.md'),
      /^\| `verify` _\(root\)_ .*confirmed change, with `--tree`/m
    );
  });
});

it('pushes to equivalent advertised endpoints and refuses different endpoints or drift', () => {
  const reference = read('REFERENCE.md');
  const recipe = (start: string) => {
    const at = reference.indexOf(start);
    assert.ok(at >= 0, start);
    return reference.slice(at, reference.indexOf('\n```', at));
  };
  const bind = recipe('# $head_qualified is');
  const publish = recipe('# Restore resolve_push');
  const cwd = mkdtempSync(join(tmpdir(), 'address-review-push-'));
  try {
    const git = (...args: string[]) => execFileSync('git', args, { cwd });
    git('init', '-q');
    git('remote', 'add', 'origin', 'https://github.com/Octo/App.git');
    writeFileSync(
      join(cwd, 'gh'),
      `#!/bin/sh
case "$1" in
  auth) exit 0 ;;
  api) printf '%s\\n' '{"id":7,"full_name":"Octo/App","html_url":"https://github.com/Octo/App","clone_url":"https://github.com/Octo/App.git","ssh_url":"git@github.com:Octo/App.git","fork":false}' ;;
  *) exit 1 ;;
esac
`,
      { mode: 0o755 }
    );
    const run = (
      pushUrl: string,
      advertised: string,
      after = '',
      extra = ''
    ) => {
      git('remote', 'set-url', '--push', 'origin', pushUrl);
      if (extra) git('remote', 'set-url', '--add', '--push', 'origin', extra);
      return spawnSync(
        'sh',
        [
          '-ec',
          `${bind}
if [ -n "$after" ]; then git remote set-url --push origin "$after"; fi
branch=work head_oid=old local_oid=new
git() {
  case "$1" in
    ls-remote) printf 'old\\trefs/heads/work\\n' ;;
    push) printf 'pushed %s\\n' "$*" ;;
    *) command git "$@" ;;
  esac
}
${publish}`
        ],
        {
          cwd,
          encoding: 'utf8',
          env: {
            ...process.env,
            PATH: `${cwd}:${process.env.PATH}`,
            ...checkoutRuntime(skill),
            skill,
            provider: 'github',
            head_qualified: 'github.com/Octo/App',
            endpoints: advertised,
            after
          }
        }
      );
    };
    const ssh = 'git@github.com:Octo/App.git';
    const https = 'https://github.com/Octo/App.git';
    for (const [url, advertised] of [
      ['git+ssh://git@github.com/Octo/App.git', ssh],
      ['ssh+git://git@github.com:22/Octo/App.git', ssh],
      ['https://token@GITHUB.com:443/Octo/App.git', https]
    ] as const) {
      const done = run(url, advertised);
      assert.equal(done.status, 0, done.stderr);
      assert.equal(
        done.stdout,
        `origin\t${advertised}\npushed push --no-follow-tags origin new:refs/heads/work\n`
      );
    }
    for (const [url, advertised, after] of [
      ['ssh://git@github.com:2222/Octo/App.git', ssh],
      ['https://github.com:8443/Octo/App.git', https],
      ['http://github.com:443/Octo/App.git', https],
      ['https://github.com/Octo/app.git', https],
      [ssh, https],
      [ssh, ssh, 'git@github.com:Octo/Other.git']
    ] as const) {
      const done = run(url, advertised, after);
      assert.notEqual(done.status, 0, url);
      assert.doesNotMatch(done.stdout, /^pushed /m);
    }
    const multiple = run(https, https, '', ssh);
    assert.notEqual(multiple.status, 0, multiple.stdout);
    assert.doesNotMatch(multiple.stdout, /^pushed /m);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
