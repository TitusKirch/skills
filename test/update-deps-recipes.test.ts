// The commands `update-deps` prints for a bounded run, against packages that offer more
// than the run may take. They resolve from files, npm from a server on this machine.
//
// A default Go run took v1 of a module it had at v0, because the two share a path. A
// `patch` run used the minor command, and a Composer major moved a package out of
// `require-dev`, into what production installs. `npm install <pkg>@<version>` rewrote a
// tilde to a caret.

import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { crc32 } from 'node:zlib';
import { ROOT } from './helpers.ts';

const reference = readFileSync(
  join(ROOT, 'skills/repo/update-deps/REFERENCE.md'),
  'utf8'
);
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
    it('stays below a major that shares the module path, vendored', () => {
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
        GOFLAGS: '-modcacherw',
        GOMODCACHE: join(base, 'modcache'),
        GOCACHE: join(base, 'gocache')
      };
      const go = ecosystem('go');
      sh(app, 'go mod tidy && go mod vendor', env);

      const offered = sh(app, printed(go, /^go list .*-u -m all$/), env);
      assert.match(offered, /example\.org\/zero v0\.9\.0 \[v1\.0\.0\]/);
      assert.match(
        offered,
        /example\.org\/one v1\.0\.0 \[v2\.0\.0\+incompatible\]/
      );

      const versions = printed(go, /^go list .*-versions <module>$/);
      assert.equal(
        sh(app, versions.replace('<module>', 'example.org/zero'), env),
        'example.org/zero v0.9.0 v0.9.1 v1.0.0\n'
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
        sh(app, printed(go, /^go list (?!.*-u ).*-m all$/), env),
        'app\nexample.org/one v1.1.0\nexample.org/zero v0.9.1\n'
      );
      sh(
        app,
        `go mod tidy && ${printed(go, /^go mod vendor$/)} && go vet ./...`,
        env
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

    const help = spawnSync('composer', ['update', '--help'], {
      encoding: 'utf8',
      env: { ...process.env, ...env }
    });
    it(
      'a patch run takes the patch, not the minor the caret admits',
      {
        skip: help.stdout?.includes('--patch-only')
          ? false
          : 'this composer has no --patch-only'
      },
      () => {
        const { dir, read } = project('require');
        sh(dir, printed(composer, /^composer update --patch-only$/), env);
        assert.equal(read('composer.lock').packages[0].version, '1.2.1');
      }
    );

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

/** A package as a registry serves it: a gzipped tar with one top-level folder. */
function pack(folder: string, files: Record<string, string>): Buffer {
  const dir = mkdtempSync(join(base, 'pack-'));
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(dir, folder, name, '..'), { recursive: true });
    writeFileSync(join(dir, folder, name), text);
  }
  const tar = spawnSync('tar', ['-czf', '-', '-C', dir, folder]);
  assert.equal(tar.status, 0, String(tar.stderr));
  return tar.stdout;
}

describe('a patch run on a native npm project', () => {
  it('takes the patch and leaves the declared constraint as it was', async (t) => {
    const tarballs = new Map(
      ['1.2.0', '1.2.1', '1.3.0'].map((version) => [
        version,
        pack('package', {
          'package.json': JSON.stringify({ name: 'sample', version })
        })
      ])
    );
    const server = createServer((request, response) => {
      const asked = /sample-(.+)\.tgz$/.exec(request.url ?? '')?.[1];
      if (asked) return void response.end(tarballs.get(asked));
      const versions = [...tarballs].map(([version, tarball]) => [
        version,
        {
          name: 'sample',
          version,
          dist: {
            tarball: `${registry}/sample-${version}.tgz`,
            integrity: `sha512-${createHash('sha512').update(tarball).digest('base64')}`
          }
        }
      ]);
      response.end(
        JSON.stringify({
          name: 'sample',
          'dist-tags': { latest: '1.3.0' },
          versions: Object.fromEntries(versions)
        })
      );
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => server.close());
    const registry = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    const dir = mkdtempSync(join(base, 'npm-'));
    const manifest = (range: string) =>
      writeFileSync(
        join(dir, 'package.json'),
        JSON.stringify({ name: 'app', dependencies: { sample: range } })
      );
    const read = (file: string) =>
      JSON.parse(readFileSync(join(dir, file), 'utf8'));
    // Not `sh`: that one blocks, and the registry answers from this process.
    const npm = async (command: string) => {
      const child = spawn('sh', ['-c', command], {
        cwd: dir,
        stdio: 'ignore',
        env: {
          PATH: process.env.PATH,
          HOME: dir,
          npm_config_registry: registry,
          npm_config_audit: 'false',
          npm_config_update_notifier: 'false'
        }
      });
      const [status] = await once(child, 'close');
      assert.equal(status, 0, command);
    };
    manifest('1.2.0');
    await npm('npm install');
    manifest('~1.2.0');
    await npm('npm install');

    const patch = printed(reference, /^npm \w+ <pkg>/);
    await npm(patch.replace('<pkg>', 'sample').replace('<version>', '1.2.1'));
    const lock = read('package-lock.json').packages;
    assert.equal(lock['node_modules/sample'].version, '1.2.1');
    assert.equal(read('package.json').dependencies.sample, '~1.2.0');
  });
});

describe(
  'a patch run on Cargo',
  { skip: runs('cargo', '--version') ? false : 'cargo is not installed' },
  () => {
    it('moves the one locked version it names, not its namesake', () => {
      const registry = join(base, 'crates');
      const home = join(base, 'cargo');
      const app = join(base, 'crate-app');
      mkdirSync(join(registry, 'index', 'wi', 'dg'), { recursive: true });
      mkdirSync(home);
      mkdirSync(join(app, 'src'), { recursive: true });
      const toml = (name: string, version: string) =>
        `[package]\nname = "${name}"\nversion = "${version}"\nedition = "2021"\n`;
      const index = ['1.0.0', '1.0.1', '1.1.0', '2.0.0'].map((vers) => {
        const crate = pack(`widget-${vers}`, {
          'Cargo.toml': toml('widget', vers),
          'src/lib.rs': ''
        });
        writeFileSync(join(registry, `widget-${vers}.crate`), crate);
        const cksum = createHash('sha256').update(crate).digest('hex');
        return JSON.stringify({
          name: 'widget',
          vers,
          deps: [],
          cksum,
          features: {},
          yanked: false
        });
      });
      writeFileSync(
        join(registry, 'index', 'wi', 'dg', 'widget'),
        `${index.join('\n')}\n`
      );
      writeFileSync(
        join(home, 'config.toml'),
        `[source.crates-io]\nreplace-with = "files"\n[source.files]\nlocal-registry = ${JSON.stringify(registry)}\n`
      );
      writeFileSync(join(app, 'src', 'main.rs'), 'fn main() {}\n');
      const manifest = (one: string) =>
        writeFileSync(
          join(app, 'Cargo.toml'),
          `${toml('app', '0.1.0')}[dependencies]\nwidget = "${one}"\nnext = { package = "widget", version = "2" }\n`
        );
      const env = { CARGO_HOME: home };
      manifest('=1.0.0');
      sh(app, 'cargo generate-lockfile', env);
      manifest('1');

      const patch = printed(reference, /^cargo update -p .*--precise /);
      sh(
        app,
        patch
          .replace('<crate>', 'widget')
          .replace('<locked>', '1.0.0')
          .replace('<version>', '1.0.1'),
        env
      );
      const lock = readFileSync(join(app, 'Cargo.lock'), 'utf8');
      const locked = [...lock.matchAll(/name = "widget"\nversion = "(.+)"/g)];
      assert.deepEqual(
        locked.map((match) => match[1]),
        ['1.0.1', '2.0.0']
      );
    });
  }
);
