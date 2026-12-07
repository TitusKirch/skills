// The commands `update-deps` prints for a bounded Go and Composer run, against packages
// that offer more than the run may take. Both resolve from files; nothing is fetched.
//
// A default Go run took v1 of a module it had at v0, because the two share a path. A
// `patch` run used the minor command, and a Composer major moved a package out of
// `require-dev`, into what production installs.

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
import { after, describe, it } from 'node:test';
import { crc32 } from 'node:zlib';
import { ROOT } from './helpers.ts';

const ecosystem = (name: string) =>
  readFileSync(
    join(ROOT, 'skills/repo/update-deps/ecosystems', `${name}.md`),
    'utf8'
  );
/** The one command in `text` that `shape` matches, as printed between backticks. */
const printed = (text: string, shape: RegExp) => {
  const found = [...text.matchAll(/`([^`\n]+)`/g)]
    .map((match) => match[1] as string)
    .filter((command) => shape.test(command));
  assert.ok(found.length > 0, `no printed command matches ${shape}`);
  return found[0] as string;
};

const base = mkdtempSync(join(tmpdir(), 'update-deps-'));
after(() => rmSync(base, { recursive: true, force: true }));

const runs = (command: string, ...args: string[]) =>
  spawnSync(command, args, { stdio: 'ignore' }).status === 0;
const sh = (cwd: string, script: string, env: Record<string, string>) => {
  const run = spawnSync('sh', ['-c', script], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, ...env }
  });
  assert.equal(run.status, 0, run.stderr);
  return run.stdout;
};

/** A zip of stored entries, which is all a module proxy has to serve. */
function zip(files: Record<string, string>): Buffer {
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const path = Buffer.from(name);
    const data = Buffer.from(text);
    const meta = Buffer.alloc(26);
    meta.writeUInt16LE(20, 0);
    meta.writeUInt32LE(crc32(data), 10);
    meta.writeUInt32LE(data.length, 14);
    meta.writeUInt32LE(data.length, 18);
    meta.writeUInt16LE(path.length, 22);
    const entry = Buffer.concat([Buffer.from('PK\x03\x04'), meta, path, data]);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    central.push(
      Buffer.concat([Buffer.from('PK\x01\x02\x14\x00'), meta, tail, path])
    );
    local.push(entry);
    offset += entry.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1');
  end.writeUInt16LE(central.length, 8);
  end.writeUInt16LE(central.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

describe(
  'a default Go run',
  { skip: runs('go', 'version') ? false : 'go is not installed' },
  () => {
    it('stays below a major that shares the module path', () => {
      const proxy = join(base, 'proxy');
      const serve = (module: string, versions: string[], hasMod: boolean) => {
        const dir = join(proxy, module, '@v');
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, 'list'), `${versions.join('\n')}\n`);
        for (const version of versions) {
          const at = `${module}@${version}`;
          const mod = `module ${module}\n`;
          writeFileSync(
            join(dir, `${version}.info`),
            JSON.stringify({ Version: version, Time: '2024-01-01T00:00:00Z' })
          );
          writeFileSync(join(dir, `${version}.mod`), mod);
          writeFileSync(
            join(dir, `${version}.zip`),
            zip({
              ...(hasMod ? { [`${at}/go.mod`]: mod } : {}),
              [`${at}/lib.go`]: 'package lib\n\nfunc F() {}\n'
            })
          );
        }
      };
      serve('example.org/zero', ['v0.9.0', 'v0.9.1', 'v1.0.0'], true);
      serve(
        'example.org/one',
        ['v1.0.0', 'v1.1.0', 'v2.0.0+incompatible'],
        false
      );

      const app = join(base, 'app');
      mkdirSync(app);
      writeFileSync(
        join(app, 'go.mod'),
        'module app\n\ngo 1.18\n\nrequire (\n\texample.org/one v1.0.0\n\texample.org/zero v0.9.0\n)\n'
      );
      writeFileSync(
        join(app, 'main.go'),
        'package main\n\nimport (\n\tone "example.org/one"\n\tzero "example.org/zero"\n)\n\nfunc main() { one.F(); zero.F() }\n'
      );
      const env = {
        GOPROXY: `file://${proxy}`,
        GOSUMDB: 'off',
        GONOPROXY: 'none',
        GOTOOLCHAIN: 'local',
        GOFLAGS: '-mod=mod -modcacherw',
        GOMODCACHE: join(base, 'modcache'),
        GOCACHE: join(base, 'gocache')
      };
      const go = ecosystem('go');
      sh(app, 'go mod tidy', env);

      const offered = sh(app, printed(go, /^go list -u -m all$/), env);
      assert.match(offered, /example\.org\/zero v0\.9\.0 \[v1\.0\.0\]/);
      assert.match(
        offered,
        /example\.org\/one v1\.0\.0 \[v2\.0\.0\+incompatible\]/
      );

      const bounded = printed(go, /^go get -u \.\/\.\.\. <module>@<version>$/);
      sh(
        app,
        bounded.replace(
          '<module>@<version>',
          'example.org/zero@v0.9.1 example.org/one@v1.1.0'
        ),
        env
      );
      assert.equal(
        sh(app, 'go list -m all', env),
        'app\nexample.org/one v1.1.0\nexample.org/zero v0.9.1\n'
      );
    });
  }
);

describe(
  'a bounded Composer run',
  {
    skip: runs('composer', '--version') ? false : 'composer is not installed'
  },
  () => {
    const env = {
      COMPOSER_HOME: join(base, 'composer'),
      COMPOSER_ALLOW_SUPERUSER: '1',
      COMPOSER_NO_INTERACTION: '1',
      COMPOSER_DISABLE_NETWORK: '1'
    };
    const composer = ecosystem('composer');

    /** A project whose `section` holds demo/lib at ^1.2.0, locked at 1.2.0. */
    const project = (section: string) => {
      const dir = mkdtempSync(join(base, 'php-'));
      const versions = ['1.2.0', '1.2.1', '1.3.0', '7.0.0'];
      writeFileSync(
        join(dir, 'composer.json'),
        JSON.stringify({
          repositories: [
            {
              type: 'package',
              package: versions.map((version) => ({
                name: 'demo/lib',
                version,
                type: 'metapackage'
              }))
            },
            { 'packagist.org': false }
          ],
          [section]: { 'demo/lib': '^1.2.0' }
        })
      );
      sh(dir, 'composer update --with demo/lib:1.2.0', env);
      const read = (file: string) =>
        JSON.parse(readFileSync(join(dir, file), 'utf8'));
      return { dir, read };
    };

    it('a patch run takes the patch, not the minor the caret admits', () => {
      const { dir, read } = project('require');
      sh(dir, printed(composer, /^composer update --patch-only$/), env);
      assert.equal(read('composer.lock').packages[0].version, '1.2.1');
    });

    it('a major leaves a development package in require-dev', () => {
      const { dir, read } = project('require-dev');
      const major = printed(composer, /^composer require --dev /);
      sh(dir, major.replace('<pkg>:^7.0', "'demo/lib:^7.0'"), env);
      const manifest = read('composer.json');
      assert.deepEqual(manifest['require-dev'], { 'demo/lib': '^7.0' });
      assert.equal(manifest.require, undefined);
    });
  }
);
