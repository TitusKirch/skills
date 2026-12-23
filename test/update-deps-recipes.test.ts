// The commands `update-deps` prints for a bounded run, against packages that offer more
// than the run may take. They resolve from files, npm from a server on this machine.
//
// A default Go run took v1 of a module it had at v0, because the two share a path. A
// `patch` run used the minor command, and a Composer major moved a package out of
// `require-dev`, into what production installs. `npm install <pkg>@<version>` rewrote a
// tilde to a caret. A range that spans majors took the next one in a minor run, and a Go
// module raised the Go version the project asks for. A major without names moved an exact
// pin, and Go left out what only tests import, and the tools `go.mod` declares. pnpm saved an
// approved `1.x` → `2.x` as `~2.1.0`. A Go patch run took a minor of a direct requirement, and
// the vendor tree a Go workspace shares stayed at the old versions. So did a member's own one,
// because Go refuses `go mod vendor` under a `go.work`.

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
import { after, describe, it, type TestContext } from 'node:test';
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
    const proxy = join(base, 'proxy');
    /** Puts `module` on the proxy; `needs` names the Go a version's go.mod asks for. */
    const serve = (
      module: string,
      versions: string[],
      hasMod: boolean,
      needs: Record<string, string> = {},
      source = 'package lib\n\nfunc F() {}\n',
      requires: Record<string, string> = {}
    ) => {
      const dir = join(proxy, module, '@v');
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'list'), `${versions.join('\n')}\n`);
      for (const version of versions) {
        const at = `${module}@${version}`;
        const go = needs[version] ? `\ngo ${needs[version]}\n` : '';
        const require = requires[version]
          ? `\nrequire ${requires[version]}\n`
          : '';
        const mod = `module ${module}\n${go}${require}`;
        writeFileSync(
          join(dir, `${version}.info`),
          JSON.stringify({ Version: version, Time: '2024-01-01T00:00:00Z' })
        );
        writeFileSync(join(dir, `${version}.mod`), mod);
        writeFileSync(
          join(dir, `${version}.zip`),
          zip({
            ...(hasMod ? { [`${at}/go.mod`]: mod } : {}),
            [`${at}/lib.go`]: source
          })
        );
      }
    };
    const env = {
      GOPROXY: `file://${proxy}`,
      GOSUMDB: 'off',
      // Empty, not `none`: any value makes `-u=patch` fail before it asks the proxy.
      GONOPROXY: '',
      GOPRIVATE: '',
      GOENV: 'off',
      GOTOOLCHAIN: 'local',
      GOFLAGS: '-modcacherw',
      GOMODCACHE: join(base, 'modcache'),
      GOCACHE: join(base, 'gocache')
    };
    const go = ecosystem('go');

    it('stays below a major that shares the module path, vendored', () => {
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

      const bounded = printed(go, /^go get -u .*<module>@<version>$/);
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

    it('holds a module that needs a newer Go than the project does', () => {
      serve('example.org/api', ['v1.2.0', 'v1.2.1'], true, {
        'v1.2.0': '1.17',
        'v1.2.1': '1.21'
      });
      serve('example.org/plain', ['v1.0.0', 'v1.1.0'], true, {
        'v1.0.0': '1.17',
        'v1.1.0': '1.17'
      });
      const app = join(base, 'minimum');
      mkdirSync(app);
      const manifest = join(app, 'go.mod');
      writeFileSync(
        manifest,
        'module app\n\ngo 1.18\n\nrequire (\n\texample.org/api v1.2.0\n\texample.org/plain v1.0.0\n)\n'
      );
      writeFileSync(
        join(app, 'main.go'),
        'package main\n\nimport (\n\tapi "example.org/api"\n\tplain "example.org/plain"\n)\n\nfunc main() { api.F(); plain.F() }\n'
      );
      sh(app, 'go mod tidy', env);

      // A Go that is older than the candidate asks for prints no version, as for one
      // that asks for nothing; the file tells them apart.
      serve('example.org/future', ['v1.0.0'], true, { 'v1.0.0': '1.999' });
      serve('example.org/bare', ['v1.0.0'], true);
      const needs = printed(go, /^go list .*GoVersion.* <module>@<version>$/);
      const candidates =
        'example.org/api@v1.2.1 example.org/plain@v1.1.0 example.org/future@v1.0.0 example.org/bare@v1.0.0';
      const rows = sh(app, needs.replace('<module>@<version>', candidates), env)
        .trim()
        .split('\n')
        .map((row) => {
          const [path, version, file] = row.split(' ');
          assert.ok(file, row);
          const line = /^go (.+)$/m.exec(readFileSync(file, 'utf8'))?.[1];
          return [path, version || line];
        });
      assert.deepEqual(rows, [
        ['example.org/api', '1.21'],
        ['example.org/plain', '1.17'],
        ['example.org/future', '1.999'],
        ['example.org/bare', undefined]
      ]);

      const bounded = printed(go, /^go get -u .*<module>@<version>$/);
      sh(
        app,
        `${bounded.replace('<module>@<version>', 'example.org/api@v1.2.0')} && go mod tidy`,
        env
      );
      const after = readFileSync(manifest, 'utf8');
      assert.match(after, /^go 1\.18$/m);
      assert.match(after, /example\.org\/api v1\.2\.0$/m);
      assert.match(after, /example\.org\/plain v1\.1\.0$/m);
    });

    const bulk = {
      patch: /^go get -u=patch .*\.\/\.\.\.$/,
      minor: /^go get -u (-t )?\.\/\.\.\.$/
    };
    for (const [range, version] of [
      ['patch', 'v1.0.1'],
      ['minor', 'v1.1.0']
    ] as const)
      it(`a ${range} run also updates what only the tests import`, () => {
        const modules = ['example.org/prod', 'example.org/check'];
        for (const module of modules)
          serve(module, ['v1.0.0', 'v1.0.1', 'v1.1.0'], true);
        const app = mkdtempSync(join(base, 'tested-'));
        const manifest = join(app, 'go.mod');
        writeFileSync(
          manifest,
          `module app\n\ngo 1.18\n\nrequire (\n${modules.map((module) => `\t${module} v1.0.0\n`).join('')})\n`
        );
        writeFileSync(
          join(app, 'main.go'),
          'package main\n\nimport prod "example.org/prod"\n\nfunc main() { prod.F() }\n'
        );
        writeFileSync(
          join(app, 'main_test.go'),
          'package main\n\nimport (\n\t"testing"\n\n\tcheck "example.org/check"\n)\n\nfunc TestF(t *testing.T) { check.F() }\n'
        );
        sh(app, 'go mod tidy', env);
        // The table every run reads first prints the same command.
        assert.equal(printed(reference, bulk[range]), printed(go, bulk[range]));
        sh(app, `${printed(go, bulk[range])} && go mod tidy`, env);
        const after = readFileSync(manifest, 'utf8');
        for (const module of modules)
          assert.ok(after.includes(`${module} ${version}\n`), after);
      });

    it('a patch run keeps a direct requirement below the minor another patch needs', () => {
      const common = 'example.org/common';
      const ui = 'example.org/ui';
      serve(common, ['v1.0.0', 'v1.0.1', 'v1.1.0'], true);
      serve(
        ui,
        ['v1.0.0', 'v1.0.1'],
        true,
        {},
        `package ui\n\nimport _ "${common}"\n\nfunc F() {}\n`,
        { 'v1.0.0': `${common} v1.0.0`, 'v1.0.1': `${common} v1.1.0` }
      );
      const after = (command: string) => {
        const app = mkdtempSync(join(base, 'direct-'));
        writeFileSync(
          join(app, 'go.mod'),
          `module app\n\ngo 1.18\n\nrequire (\n\t${common} v1.0.0\n\t${ui} v1.0.0\n)\n`
        );
        writeFileSync(
          join(app, 'main.go'),
          `package main\n\nimport (\n\tcommon "${common}"\n\tui "${ui}"\n)\n\nfunc main() { common.F(); ui.F() }\n`
        );
        sh(app, `go mod tidy && ${command} && go mod tidy`, env);
        return sh(app, printed(go, /^go list (?!.*-u ).*-m all$/), env);
      };
      const patch = printed(go, bulk.patch);
      assert.match(after(patch), /common v1\.1\.0/);
      assert.match(
        go,
        /in a `patch` run, a direct requirement that crossed a minor/
      );
      assert.equal(
        after(`${patch} ${common}@v1.0.1`),
        `app\n${common} v1.0.1\n${ui} v1.0.0\n`
      );
    });

    const minor = /go1\.(\d+)/.exec(
      spawnSync('go', ['version'], {
        encoding: 'utf8',
        env: { ...process.env, ...env }
      }).stdout
    )?.[1];
    it(
      'also updates the tools go.mod declares, and holds one by name',
      {
        skip:
          Number(minor) >= 24 ? false : 'this go has no tool directive (1.24)'
      },
      () => {
        const modules = [
          'example.org/used',
          'example.org/gen',
          'example.org/lint'
        ];
        for (const module of modules)
          serve(
            module,
            ['v1.0.0', 'v1.0.1', 'v1.1.0'],
            true,
            {},
            module === 'example.org/used'
              ? undefined
              : 'package main\n\nfunc main() {}\n'
          );
        const after = (command: string) => {
          const app = mkdtempSync(join(base, 'tools-'));
          writeFileSync(
            join(app, 'go.mod'),
            `module app\n\ngo 1.24\n\ntool (\n\texample.org/gen\n\texample.org/lint\n)\n\nrequire (\n${modules.map((module) => `\t${module} v1.0.0\n`).join('')})\n`
          );
          writeFileSync(
            join(app, 'main.go'),
            'package main\n\nimport used "example.org/used"\n\nfunc main() { used.F() }\n'
          );
          sh(app, `go mod tidy && ${command} && go mod tidy`, env);
          const listed = sh(app, 'go list -m all', env);
          return modules.map(
            (module) => new RegExp(`^${module} (.+)$`, 'm').exec(listed)?.[1]
          );
        };
        const tools = printed(go, /^go get -u -t .* tool$/);
        assert.equal(tools, `${printed(go, bulk.minor)} tool`);
        assert.deepEqual(after(tools), ['v1.1.0', 'v1.1.0', 'v1.1.0']);
        assert.deepEqual(after(`${printed(go, bulk.patch)} tool`), [
          'v1.0.1',
          'v1.0.1',
          'v1.0.1'
        ]);
        // `tool` and a version for a tool's own module conflict: the other tool is named.
        assert.match(go, /name the approved tools' packages in its place/);
        const held = printed(go, /^go get -u .*<module>@<version>$/).replace(
          '<module>@<version>',
          'example.org/lint example.org/gen@v1.0.0'
        );
        assert.deepEqual(after(held), ['v1.1.0', 'v1.0.0', 'v1.1.0']);
      }
    );
    it(
      'rebuilds the vendor tree a workspace shares, once its members moved',
      {
        skip:
          Number(minor) >= 22 ? false : 'this go has no go work vendor (1.22)'
      },
      () => {
        serve('example.org/shared', ['v1.0.0', 'v1.1.0'], true);
        const root = mkdtempSync(join(base, 'work-'));
        const members = ['one', 'two'];
        writeFileSync(
          join(root, 'go.work'),
          'go 1.22\n\nuse (\n\t./one\n\t./two\n)\n'
        );
        for (const member of members) {
          mkdirSync(join(root, member));
          writeFileSync(
            join(root, member, 'go.mod'),
            `module example.test/${member}\n\ngo 1.22\n\nrequire example.org/shared v1.0.0\n`
          );
          writeFileSync(
            join(root, member, 'main.go'),
            'package main\n\nimport shared "example.org/shared"\n\nfunc main() { shared.F() }\n'
          );
        }
        for (const member of members)
          sh(join(root, member), 'go mod tidy', env);
        const vendor = printed(go, /^go work vendor$/);
        sh(root, vendor, env);
        // What tells this tree from one `go mod vendor` made for a single module.
        assert.match(go, /starts with `## workspace`, `go work vendor`/);
        const manifest = join(root, 'vendor/modules.txt');
        assert.match(readFileSync(manifest, 'utf8'), /^## workspace\n/);
        for (const member of members)
          sh(
            join(root, member),
            `${printed(go, bulk.minor)} && go mod tidy`,
            env
          );
        sh(root, `${vendor} && go vet ./one ./two`, env);
        assert.match(
          readFileSync(manifest, 'utf8'),
          /^# example\.org\/shared v1\.1\.0$/m
        );
      }
    );

    it('rebuilds the vendor tree of a single member under a go.work', () => {
      serve('example.org/single', ['v1.0.0', 'v1.1.0'], true);
      const root = mkdtempSync(join(base, 'member-'));
      const api = join(root, 'api');
      mkdirSync(api);
      writeFileSync(
        join(api, 'go.mod'),
        'module example.test/api\n\ngo 1.18\n\nrequire example.org/single v1.0.0\n'
      );
      writeFileSync(
        join(api, 'main.go'),
        'package main\n\nimport single "example.org/single"\n\nfunc main() { single.F() }\n'
      );
      // The member's standalone build made the tree; the workspace came on top.
      sh(api, 'go mod tidy && go mod vendor', env);
      writeFileSync(join(root, 'go.work'), 'go 1.18\n\nuse ./api\n');
      const member = printed(go, /^GOWORK=off go mod vendor$/);
      sh(api, `${printed(go, bulk.minor)} && go mod tidy && ${member}`, env);
      assert.match(
        readFileSync(join(api, 'vendor/modules.txt'), 'utf8'),
        /^# example\.org\/single v1\.1\.0$/m
      );
      sh(api, 'GOWORK=off go vet ./...', env);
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

    /** A project whose `section` holds demo/lib at `range`, locked at 1.2.0. */
    const project = (section: string, range = '^1.2.0') => {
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
          [section]: { 'demo/lib': range }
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

    it('a minor run stays in the locked major where the constraint admits the next', () => {
      const { dir, read } = project('require', '^1.2 || ^7.0');
      const dry = printed(composer, /^composer update --dry-run$/);
      // Composer reports what it would do on stderr.
      assert.match(
        sh(dir, `${dry} 2>&1`, env),
        /demo\/lib \(1\.2\.0 => 7\.0\.0\)/
      );
      const bounded = printed(composer, /^composer update --with /);
      sh(dir, bounded.replace('<pkg>:6.*', 'demo/lib:1.*'), env);
      assert.equal(read('composer.lock').packages[0].version, '1.3.0');
      assert.deepEqual(read('composer.json').require, {
        'demo/lib': '^1.2 || ^7.0'
      });
    });

    it('the report names options this composer has', () => {
      const { dir } = project('require');
      const option = printed(composer, /^--minor/);
      sh(dir, `composer outdated --direct ${option}`, env);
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

/** A registry on this machine that serves each of `names` at `versions`. */
async function npmRegistry(
  t: TestContext,
  names: string[],
  versions: string[]
): Promise<string> {
  const tarballs = new Map(
    names.flatMap((name) =>
      versions.map((version) => [
        `${name}-${version}`,
        pack('package', { 'package.json': JSON.stringify({ name, version }) })
      ])
    )
  );
  const server = createServer((request, response) => {
    const url = request.url ?? '';
    const file = url.slice(url.lastIndexOf('/') + 1);
    if (file.endsWith('.tgz'))
      return void response.end(tarballs.get(file.slice(0, -'.tgz'.length)));
    const name = url.slice(1);
    if (!names.includes(name)) return void response.writeHead(404).end('{}');
    const entry = (version: string) => {
      const tarball = tarballs.get(`${name}-${version}`) as Buffer;
      return {
        name,
        version,
        dist: {
          tarball: `${registry}/${name}-${version}.tgz`,
          integrity: `sha512-${createHash('sha512').update(tarball).digest('base64')}`
        }
      };
    };
    response.setHeader('content-type', 'application/json');
    response.end(
      JSON.stringify({
        name,
        'dist-tags': { latest: versions.at(-1) },
        time: Object.fromEntries(
          versions.map((version) => [version, '2024-01-01T00:00:00Z'])
        ),
        versions: Object.fromEntries(
          versions.map((version) => [version, entry(version)])
        )
      })
    );
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const registry = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return registry;
}

/** A Node project of its own, with nothing of the caller's home or environment. */
function nodeProject(registry: string) {
  const dir = mkdtempSync(join(base, 'node-'));
  writeFileSync(join(dir, '.npmrc'), `registry=${registry}/\n`);
  const read = (file: string) =>
    JSON.parse(readFileSync(join(dir, file), 'utf8'));
  return {
    read,
    manifest: (dependencies: Record<string, string>) =>
      writeFileSync(
        join(dir, 'package.json'),
        JSON.stringify({ name: 'app', dependencies })
      ),
    installed: (name: string) =>
      read(`node_modules/${name}/package.json`).version,
    // Not `sh`: that one blocks, and the registry answers from this process.
    run: async (command: string) => {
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
    }
  };
}

describe('a patch run on a native npm project', () => {
  it('takes the patch and leaves the declared constraint as it was', async (t) => {
    const versions = ['1.2.0', '1.2.1', '1.3.0'];
    const registry = await npmRegistry(t, ['sample'], versions);
    const { manifest, read, run } = nodeProject(registry);
    manifest({ sample: '1.2.0' });
    await run('npm install');
    manifest({ sample: '~1.2.0' });
    await run('npm install');

    const patch = printed(reference, /^npm \w+ <pkg>/);
    await run(patch.replace('<pkg>', 'sample').replace('<version>', '1.2.1'));
    const lock = read('package-lock.json').packages;
    assert.equal(lock['node_modules/sample'].version, '1.2.1');
    assert.equal(read('package.json').dependencies.sample, '~1.2.0');
  });
});

describe('a minor run on a native Node project', () => {
  const ranges = { sample: '^1.2.0', series: '1.2.x' };
  const bulk = (manager: string) =>
    printed(reference, /^pnpm update$/).replace('pnpm', manager);
  const cases = [
    { manager: 'npm', command: () => bulk('npm'), saved: ranges },
    {
      manager: 'pnpm',
      command: () => bulk('pnpm'),
      saved: { sample: '^1.3.0', series: '1.2.1' }
    },
    {
      manager: 'pnpm',
      command: () => printed(reference, /^pnpm update --no-save$/),
      saved: ranges
    },
    {
      manager: 'bun',
      command: () => bulk('bun'),
      saved: { sample: '^1.3.0', series: '^1.2.1' }
    }
  ];
  for (const { manager, command, saved } of cases)
    it(
      `${manager} takes every update and writes ${Object.values(saved).join(', ')}`,
      {
        // npm comes with Node, and pnpm runs these tests.
        skip:
          manager === 'bun' && !runs('bun', '--version')
            ? 'bun is not installed'
            : false
      },
      async (t) => {
        const versions = ['1.2.0', '1.2.1', '1.3.0', '2.0.0'];
        const registry = await npmRegistry(t, Object.keys(ranges), versions);
        const { manifest, read, installed, run } = nodeProject(registry);
        const install =
          manager === 'pnpm'
            ? 'pnpm install --no-frozen-lockfile'
            : `${manager} install`;
        manifest({ sample: '1.2.0', series: '1.2.0' });
        await run(install);
        manifest(ranges);
        await run(install);
        assert.equal(installed('sample'), '1.2.0');

        await run(command());
        assert.deepEqual(read('package.json').dependencies, saved);
        // What the lock holds is what a frozen install brings back.
        await run(
          manager === 'npm' ? 'npm ci' : `${manager} install --frozen-lockfile`
        );
        assert.equal(installed('sample'), '1.3.0');
        assert.equal(installed('series'), '1.2.1');

        // bun widened `1.2.x`: the old constraint goes back, and the update stays.
        if (manager === 'bun') {
          manifest({ ...saved, series: ranges.series });
          await run(printed(reference, /^bun install$/));
          assert.equal(read('package.json').dependencies.series, '1.2.x');
          await run('bun install --frozen-lockfile');
          assert.equal(installed('series'), '1.2.1');
        }

        // The same command crosses a major the range admits. The lock alone shows it, with
        // nothing installed and no hook run.
        const spanning = { ...saved, sample: '^1.2.0 || ^2.0.0' };
        manifest(spanning);
        await run(install);
        assert.equal(installed('sample'), '1.3.0');
        const lockOnly = printed(
          reference,
          new RegExp(`^${manager} update --(package-lock|lockfile)-only$`)
        );
        await run(manager === 'pnpm' ? `${lockOnly} --no-save` : lockOnly);
        assert.equal(installed('sample'), '1.3.0');
        // bun rewrites it: the old constraint goes back, and the version stays.
        if (manager === 'bun') {
          manifest(spanning);
          await run(printed(reference, /^bun install$/));
        }
        await run(
          manager === 'npm'
            ? printed(reference, /^npm ci$/)
            : `${manager} install --frozen-lockfile`
        );
        assert.deepEqual(read('package.json').dependencies, spanning);
        assert.equal(installed('sample'), '2.0.0');
      }
    );
});

describe('a major run on a native Node project', () => {
  for (const [manager, shape] of [
    ['pnpm', /^pnpm update --latest/],
    ['bun', /^bun update --latest/]
  ] as const)
    it(
      `${manager} moves the approved package and no other`,
      {
        skip:
          manager === 'bun' && !runs('bun', '--version')
            ? 'bun is not installed'
            : false
      },
      async (t) => {
        const names = ['sample', 'pinned', 'held'];
        const registry = await npmRegistry(t, names, ['1.2.0', '2.0.0']);
        const { manifest, read, installed, run } = nodeProject(registry);
        const before = { sample: '^1.2.0', pinned: '1.2.0', held: '^1.2.0' };
        manifest(before);
        await run(`${manager} install`);

        await run(printed(reference, shape).replace('<pkg>', 'sample'));
        assert.deepEqual(read('package.json').dependencies, {
          ...before,
          sample: '^2.0.0'
        });
        assert.deepEqual(names.map(installed), ['2.0.0', '1.2.0', '1.2.0']);
      }
    );

  for (const manager of ['npm', 'pnpm', 'bun'])
    it(
      `${manager} takes the approved declaration as it was edited`,
      {
        skip:
          manager === 'bun' && !runs('bun', '--version')
            ? 'bun is not installed'
            : false
      },
      async (t) => {
        const rule = /edit the approved declaration alone.*/.exec(reference);
        assert.ok(rule, 'no rule for a declaration the updater rewrites');
        const install = printed(rule[0], new RegExp(`^${manager} install$`));
        const names = ['sample', 'held'];
        const registry = await npmRegistry(t, names, ['1.2.0', '2.1.0']);
        const { manifest, read, installed, run } = nodeProject(registry);
        manifest({ sample: '1.x', held: '^1.2.0' });
        await run(install);
        const edited = { sample: '2.x', held: '^1.2.0' };
        manifest(edited);
        // Under CI pnpm installs from a frozen lock alone, so that is written first.
        if (manager === 'pnpm')
          await run(`CI=true ${printed(rule[0], /^pnpm install --lock/)}`);
        await run(manager === 'pnpm' ? `CI=true ${install}` : install);
        assert.deepEqual(read('package.json').dependencies, edited);
        assert.deepEqual(names.map(installed), ['2.1.0', '1.2.0']);
      }
    );
});

describe('a denial of the agent skills a dependency ships', () => {
  const recipe = reference
    .split('# skill-deny:begin')[1]
    ?.split('# skill-deny:end')[0];
  const TARBALL = 'example-pack@file:../example-pack-1.0.0.tgz';
  const WANTED = (key: string) =>
    `permissions:\n  ${key}:\n    skills: false\n`;
  /** What an install leaves: the settings, and what pnpm noted as waiting. */
  const deny = (
    pkg: string,
    settings: string | null,
    builds: string[] = []
  ) => {
    assert.ok(recipe, 'the recipe is gone');
    const dir = mkdtempSync(join(base, 'deny-'));
    const file = join(dir, 'pnpm-workspace.yaml');
    writeFileSync(join(dir, 'package.json'), '{"name":"p","version":"1.0.0"}');
    mkdirSync(join(dir, 'node_modules'));
    writeFileSync(
      join(dir, 'node_modules/.modules.yaml'),
      JSON.stringify({
        layoutVersion: 5,
        ignoredBuilds: builds,
        pendingSkills: ['taze@21.3.0', '@scope/kit@1.0.0', TARBALL]
      })
    );
    if (settings !== null) writeFileSync(file, settings);
    const run = spawnSync('sh', ['-c', recipe], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, pkg }
    });
    const now = readFileSync(file, 'utf8');
    return { status: run.status, out: run.stdout + run.stderr, now };
  };

  it('adds the denial of the pending skills and keeps every other setting', () => {
    const kept = '# why\nminimumReleaseAge: 0\n';
    for (const [pkg, settings, key] of [
      ['taze', null, 'taze'],
      ['taze', kept, 'taze'],
      ['taze', kept.trimEnd(), 'taze'],
      ['@scope/kit', kept, "'@scope/kit'"],
      [TARBALL, kept, TARBALL],
      // A grant of another capability or package is no obstacle and stays.
      ['taze', `${kept}allowBuilds:\n  taze: true\n`, 'taze'],
      [TARBALL, `${kept}allowBuilds:\n  example-pack: true\n`, TARBALL]
    ] as const) {
      const done = deny(pkg, settings);
      assert.equal(done.status, 0, `${pkg}: ${done.out}`);
      assert.equal(
        done.now.replace(/\n\n/g, '\n'),
        `${settings === null ? '' : `${settings.trimEnd()}\n`}${WANTED(key)}`
      );
    }
  });

  it('holds a package where more than its pending skills would change', () => {
    const grant = 'allowBuilds:\n  example-pack: true\n';
    for (const [pkg, settings, builds, why] of [
      // The plain name of a tarball is not pending: pnpm turns its build grant into a denial.
      ['example-pack', grant, [], /more than its pending skills|trial failed/],
      ['example-pack', 'packages: []\n', [], /more than|trial failed/],
      ['taze', 'packages: []\n', ['taze@21.3.0'], /requests more/],
      ['taze', 'permissions:\n  taze*:\n    skills: true\n', [], /decided/],
      [
        'taze',
        'permissions:\n  taze:\n    skills:\n      - other\n',
        [],
        /decided|nothing of it is pending/
      ],
      ['left-pad', 'packages: []\n', [], /nothing of it is pending/]
    ] as const) {
      const done = deny(pkg, settings, [...builds]);
      assert.equal(done.status, 3, `${pkg}: ${done.out}`);
      assert.match(done.out, why);
      assert.equal(done.now, settings, pkg);
    }
  });
});

describe('a major run on Cargo', () => {
  it('names the crates approved to move, in both files', () => {
    for (const text of [reference, ecosystem('cargo')])
      assert.equal(
        printed(text, /^cargo upgrade --incompatible/),
        'cargo upgrade --incompatible -p <crate>'
      );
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
