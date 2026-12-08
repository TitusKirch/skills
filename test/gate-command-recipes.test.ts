// The gate command `write-contributing` and `write-agent-instructions` derive, run as printed.
//
// One lockfile list across ecosystems used to pick the manager, and a `package.json` script
// was then prefixed with whatever won: a PHP project with a JavaScript toolchain got
// `composer run verify` for a script Composer does not have.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { ROOT } from './helpers.ts';

const dirs: string[] = [];
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

const cut = (skill: string, begin: string, end: string) => {
  const text = readFileSync(
    join(ROOT, `skills/docs/${skill}/REFERENCE.md`),
    'utf8'
  );
  const from = text.indexOf(begin);
  const to = text.indexOf(end, from);
  assert.ok(from !== -1 && to > from, `${skill}: no recipe at "${begin}"`);
  return text.slice(from, to);
};

const manager = cut(
  'write-contributing',
  '# Package manager of',
  '# Gate command —'
);
const gates: Record<string, string> = {
  'write-contributing': cut(
    'write-contributing',
    '# Gate command —',
    '# Intake routes —'
  ),
  'write-agent-instructions': cut(
    'write-agent-instructions',
    '# Gate command —',
    '# status-scan:begin'
  )
};

const scripts = (...names: string[]) => ({
  scripts: Object.fromEntries(names.map((name) => [name, 'true']))
});

for (const [skill, gate] of Object.entries(gates))
  describe(`${skill}: a script is run by the manager of the manifest that declares it`, () => {
    const derive = (
      files: Record<string, object | string>,
      resolved = '{}'
    ) => {
      const dir = mkdtempSync(join(tmpdir(), 'gate-'));
      dirs.push(dir);
      for (const [name, body] of Object.entries(files))
        writeFileSync(
          join(dir, name),
          typeof body === 'string' ? body : JSON.stringify(body)
        );
      const out = spawnSync(
        'sh',
        ['-c', `${manager}\n${gate}\nprintf 'verify=%s\\n' "$verify"`],
        { cwd: dir, encoding: 'utf8', env: { ...process.env, resolved } }
      );
      return out.stdout.trim().split('\n').at(-1);
    };

    it('a package.json script in a PHP project is not Composer’s', () => {
      const files = {
        'composer.lock': '{}',
        'composer.json': scripts('test'),
        'package.json': {
          packageManager: 'npm@11.15.0',
          ...scripts('verify')
        }
      };
      assert.equal(derive(files), 'verify=npm run verify');
      assert.equal(
        derive({ ...files, 'pnpm-lock.yaml': '' }),
        'verify=pnpm run verify'
      );
    });

    it('a composer.json script is not the JavaScript manager’s', () => {
      assert.equal(
        derive({
          'composer.json': scripts('check', 'test'),
          'package.json': scripts('build', 'test'),
          'pnpm-lock.yaml': ''
        }),
        'verify=composer run check'
      );
    });

    it('a package.json nothing names a manager for yields no command', () => {
      assert.equal(derive({ 'package.json': scripts('verify') }), 'verify=');
    });

    it('and does not hide the script Composer can run', () => {
      for (const key of ['verify', 'test'])
        assert.equal(
          derive({
            'composer.lock': '{}',
            'composer.json': scripts(key),
            'package.json': scripts('verify')
          }),
          `verify=composer run ${key}`
        );
    });

    it('a pin under engines names the manager too', () => {
      assert.equal(
        derive({
          'package.json': {
            engines: { packageManager: 'pnpm@10.0.0' },
            ...scripts('verify')
          }
        }),
        'verify=pnpm run verify'
      );
    });

    it('the config key still wins', () => {
      assert.equal(
        derive(
          { 'package.json': scripts('verify'), 'pnpm-lock.yaml': '' },
          '{"verify":"make all"}'
        ),
        'verify=make all'
      );
    });
  });

it('write-contributing: a Cargo repo takes its gate from CI, not from a fixed command', () => {
  // `cargo test --locked` fails before the first test where no Cargo.lock is committed.
  const text = readFileSync(
    join(ROOT, 'skills/docs/write-contributing/REFERENCE.md'),
    'utf8'
  );
  assert.doesNotMatch(text, /cargo test/);
  assert.match(text, /Cargo has no scripts.*the command CI runs/);
});
