// What resolve-config.sh promises, checked against a real repo and a real copy of
// the script. Every case here was a bug at some point or is a rule a skill relies
// on; none of them is theoretical.

import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  ROOT,
  checkoutRuntime,
  forgeIdentity,
  sandbox,
  resolve,
  pathWithoutJq,
  type Sandbox
} from './helpers.ts';

// Materialize the default standalone resolver and initialize Git once. The seed
// is never handed to a test. Explicit skill paths still get independent installs.
const seed = sandbox(null);
const boxes: Sandbox[] = [seed];
const open = (fixture: string | null, skill?: string) => {
  const box = sandbox(fixture, skill ?? seed);
  boxes.push(box);
  return box;
};
after(() => boxes.forEach((b) => b.cleanup()));

const parse = (stdout: string) => JSON.parse(stdout) as Record<string, unknown>;

test('forge resolution verifies an effective SSH remote against an authenticated project', () => {
  const box = open(null);
  const bin = join(box.repo, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'gh'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  writeFileSync(
    join(bin, 'glab'),
    `#!/bin/sh
case "$*" in
  'auth status --hostname code.example.test:8443') exit 0 ;;
  'api projects/group%2Ftools%2Fkit --hostname code.example.test:8443')
    printf '%s\\n' '{"id":42,"path_with_namespace":"group/tools/kit","web_url":"https://code.example.test:8443/group/tools/kit","http_url_to_repo":"https://code.example.test:8443/group/tools/kit.git","ssh_url_to_repo":"ssh://git@ssh.example.test:2222/group/tools/kit.git"}' ;;
  'api --hostname code.example.test:8443 projects/group%2Ftools%2Fkit')
    printf '%s\\n' '{"default_branch":"main"}' ;;
  'api projects/group%2Ftools%2Fkit/issues?state=opened&per_page=100&page=1 --hostname code.example.test:8443')
    printf '[]\\n' ;;
  *) exit 1 ;;
esac
`,
    { mode: 0o755 }
  );
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: box.repo });
  git('remote', 'add', 'upstream', 'kit:group/tools/kit.git');
  git('config', 'url.ssh://git@ssh.example.test:2222/.insteadOf', 'kit:');
  const run = resolve(
    box,
    { PATH: `${bin}:${process.env.PATH}` },
    join(ROOT, 'scripts/resolve-config.sh'),
    [
      '--forge',
      '--remote',
      'upstream',
      '--target',
      'code.example.test:8443/group/tools/kit'
    ]
  );
  assert.equal(run.status, 0, run.stderr);
  const { provider, host, repository, remote } = parse(run.stdout);
  assert.deepEqual(
    { provider, host, repository, remote },
    {
      provider: 'gitlab',
      host: 'code.example.test:8443',
      repository: 'group/tools/kit',
      remote: 'upstream'
    }
  );

  git('remote', 'rename', 'upstream', 'origin');
  const configure = (settings: object) => {
    writeFileSync(
      join(box.repo, '.tituskirch-skills.json'),
      JSON.stringify({
        ...settings,
        work: { tracker: 'gitlab' },
        superviseRepo: { closeAccepted: true }
      })
    );
    git('add', '.tituskirch-skills.json');
    git(
      '-c',
      'user.name=Fixture',
      '-c',
      'user.email=fixture@example.test',
      '-c',
      'commit.gpgsign=false',
      'commit',
      '-qm',
      'Configure GitLab'
    );
  };
  configure({});
  const forge_target = 'code.example.test:8443/group/tools/kit';
  const env = {
    PATH: `${bin}:${process.env.PATH}`,
    GITLAB_HOST: 'other.example.test',
    HOME: box.repo,
    TMPDIR: tmpdir(),
    forge_target,
    // The project's own repository, behind the SSH address above.
    GIT_SSH_COMMAND: `sh ${join(bin, 'ssh')}`,
    GIT_SSH_VARIANT: 'ssh'
  };
  const published = join(bin, 'published.git');
  git('init', '-q', '--bare', '-b', 'main', published);
  git('push', '-q', published, 'HEAD:refs/heads/main');
  writeFileSync(
    join(bin, 'ssh'),
    `#!/bin/sh\nexec git upload-pack '${published}'\n`
  );
  const snippet = (skill: string, marker: string) => {
    const text = readFileSync(join(skill, 'REFERENCE.md'), 'utf8');
    const start = text.indexOf(`# ${marker}:begin`);
    const end = text.indexOf(`# ${marker}:end`);
    assert.ok(start >= 0 && end > start, marker);
    return text.slice(start, end);
  };
  const printed = (name: string, script: (skill: string) => string) => {
    const skill = join(ROOT, 'skills', name);
    const result = spawnSync('sh', ['-c', script(skill)], {
      cwd: box.repo,
      encoding: 'utf8',
      env: { ...env, ...checkoutRuntime(skill), skill }
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  assert.equal(
    printed('repo/sync-manifest-links', (skill) =>
      snippet(skill, 'manifest-origin')
    ),
    `https://${forge_target}`
  );
  assert.equal(
    printed(
      'work/refine-issue-queue',
      () =>
        'sh "$skill/templates/work-loop.sh" --forge-target "$forge_target" candidates gitlab'
    ),
    '[]'
  );
  const loopBase = () =>
    printed(
      'repo/review-external-pr',
      (skill) => `
resolved=$(sh "$skill/templates/resolve-config.sh") || exit 1
${snippet(skill, 'review-target')}
printf '%s\\n' "$loop_base"`
    );
  // The resolver only knows fetched refs. A dev this clone still remembers is gone on the
  // remote, then one it never fetched is there.
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');
  git('update-ref', 'refs/remotes/origin/dev', 'HEAD');
  assert.equal(loopBase(), 'main');
  git('push', '-q', published, 'HEAD:refs/heads/dev');
  git('branch', '-q', '-d', '-r', 'origin/dev');
  assert.equal(loopBase(), 'dev');
  // A configured base wins over the live dev.
  configure({ pr: { base: 'next' } });
  assert.equal(loopBase(), 'next');
  configure({ pr: { base: 'dev' } });
  assert.equal(
    printed(
      'work/supervise-repo',
      (skill) => `
resolved=$(sh "$skill/templates/resolve-config.sh") || exit 1
destination=$(sh "$skill/templates/resolve-config.sh" --forge --remote origin --provider gitlab --target "$forge_target") || exit 1
governing=HEAD
${snippet(skill, 'close-approval')}`
    ),
    'true'
  );
});

describe('operation-scoped forge verification', () => {
  const fixture = () => {
    const box = open(null);
    const bin = join(box.repo, 'bin');
    mkdirSync(bin);
    writeFileSync(join(bin, 'glab'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    writeFileSync(
      join(bin, 'gh'),
      `#!/bin/sh\n${forgeIdentity(
        'github',
        ['github.com/octo/base', 'ghe.example.test:8443/octo/fork'],
        ['ghe.example.test:8443/octo/fork']
      )}\nexit 1\n`,
      { mode: 0o755 }
    );
    const git = (...args: string[]) =>
      execFileSync('git', args, { cwd: box.repo });
    const run = (...args: string[]) =>
      resolve(
        box,
        {
          PATH: `${bin}:${process.env.PATH}`
        },
        join(ROOT, 'scripts/resolve-config.sh'),
        args
      );
    return { box, git, run };
  };

  test('fetch and push target different verified projects and recheck both URLs', () => {
    const { git, run } = fixture();
    git('remote', 'add', 'origin', 'git@github.com:octo/base.git');
    git(
      'remote',
      'set-url',
      '--push',
      'origin',
      'https://user:secret@ghe.example.test:8443/octo/fork.git'
    );
    const fetch = run('--forge', '--remote', 'origin');
    assert.equal(fetch.status, 0, fetch.stderr);
    assert.equal(parse(fetch.stdout).qualified, 'github.com/octo/base');
    const args = ['--forge', '--remote', 'origin', '--role', 'push'];
    const push = run(...args);
    assert.equal(push.status, 0, push.stderr);
    assert.equal(
      parse(push.stdout).qualified,
      'ghe.example.test:8443/octo/fork'
    );
    assert.equal(parse(push.stdout).fork, true);
    assert.doesNotMatch(push.stdout + push.stderr, /secret/);
    assert.equal(run(...args, '--expect', push.stdout).status, 0);
    git(
      'remote',
      'set-url',
      '--add',
      '--push',
      'origin',
      'https://ghe.example.test:8443/octo/fork.git'
    );
    assert.equal(run(...args).status, 0);
    assert.equal(run(...args, '--single-url').status, 16);
    assert.equal(run(...args, '--expect', push.stdout).status, 16);
    assert.equal(
      run('--forge', '--remote', 'origin', '--expect', fetch.stdout).status,
      16
    );
  });

  test('requires explicit selection for two remotes or for a remote-free operation', () => {
    const { git, run } = fixture();
    assert.equal(run('--forge').status, 16);
    assert.equal(run('--forge', '--target', 'github.com/octo/base').status, 16);
    assert.equal(
      run('--forge', '--no-remote', '--target', 'github.com/octo/base').status,
      0
    );
    git('remote', 'add', 'origin', 'https://github.com/octo/base.git');
    git('remote', 'add', 'upstream', 'https://ghe.example.test:8443/octo/fork');
    assert.match(run('--forge').stderr, /origin.*upstream/);
    const selected = run(
      '--forge',
      '--target',
      'ghe.example.test:8443/octo/fork'
    );
    assert.equal(selected.status, 0, selected.stderr);
    assert.equal(parse(selected.stdout).remote, 'upstream');
    assert.equal(
      run(
        '--forge',
        '--remote',
        'origin',
        '--target',
        'ghe.example.test:8443/octo/fork'
      ).status,
      16
    );
    assert.equal(
      run('--forge', '--remote', 'origin', '--provider', 'gitlab').status,
      16
    );
    git('remote', 'set-url', 'origin', '/srv/git/unverified');
    assert.equal(run('--forge', '--remote', 'origin').status, 16);
  });

  test('retired defaults are diagnosed without selecting a host or tracker', () => {
    const { box, git, run } = fixture();
    git('remote', 'add', 'origin', 'https://github.com/octo/base.git');
    const file = join(box.repo, '.tituskirch-skills.yaml');
    writeFileSync(
      file,
      'forge: github\nforgeHost: null\nissue:\n  tracker: linear\n'
    );
    snapshot(box);
    assert.deepEqual(parse(run('--committed-only').stdout), {
      issue: { tracker: 'linear' }
    });
    const resolved = run('--forge', '--remote', 'origin');
    assert.equal(resolved.status, 0, resolved.stderr);
    assert.match(resolved.stderr, /forge matches; removable/);
    assert.match(resolved.stderr, /forgeHost previously unset/);
    assert.equal(
      run('--forge', '--remote', 'origin', '--expect', resolved.stdout).status,
      0
    );
    writeFileSync(file, 'forgeHost: another.example.test\n');
    snapshot(box);
    const checked = run(
      '--forge',
      '--remote',
      'origin',
      '--expect',
      resolved.stdout
    );
    assert.match(checked.stderr, /forgeHost conflicts/);
    assert.equal(checked.status, 16);
    assert.equal(checked.stdout, '');
    writeFileSync(
      join(box.repo, '.tituskirch-skills.local.json'),
      '{"forge":"github"}'
    );
    assert.equal(run().status, 0);
  });

  test('legacy forge hosts use the verified web scheme for migration and rechecks', async (t) => {
    const repository = 'Octo/App';
    const ssh = `git@github.com:${repository}.git`;
    for (const [scheme, defaultPort, otherDefaultPort] of [
      ['https', ':443', ':80'],
      ['http', ':80', ':443']
    ]) {
      const cases = [
        { originPort: '', legacy: 'github.com', matches: true },
        { originPort: '', legacy: `GITHUB.COM${defaultPort}`, matches: true },
        { originPort: defaultPort, legacy: 'github.com', matches: true },
        {
          originPort: defaultPort,
          legacy: `github.com${defaultPort}`,
          matches: true
        },
        {
          originPort: '',
          legacy: `github.com${otherDefaultPort}`,
          matches: false
        },
        { originPort: '', legacy: 'github.com:8443', matches: false },
        {
          originPort: ':8443',
          legacy: `github.com${defaultPort}`,
          matches: false
        },
        { originPort: ':8443', legacy: 'GITHUB.COM:8443', matches: true },
        { originPort: ':8443', legacy: 'github.com:8444', matches: false },
        {
          originPort: defaultPort,
          legacy: `other.example${defaultPort}`,
          matches: false
        }
      ];
      for (const { originPort, legacy, matches } of cases) {
        await t.test(
          `${scheme}${originPort} origin with legacy ${legacy}`,
          () => {
            const { box, git, run } = fixture();
            const web = `${scheme}://github.com${originPort}/${repository}`;
            const authority = `github.com${originPort === ':8443' ? originPort : ''}`;
            stubProject(box, authority, web);
            git('remote', 'add', 'origin', `${web}.git`);
            writeFileSync(
              join(box.repo, '.tituskirch-skills.json'),
              JSON.stringify({ forgeHost: legacy })
            );
            snapshot(box);
            check(run, 'forgeHost', matches);
          }
        );
      }
      await t.test(`SSH origin with ${scheme} web evidence`, () => {
        const { box, git, run } = fixture();
        stubProject(box, 'github.com', `${scheme}://github.com/${repository}`);
        git('remote', 'add', 'origin', ssh);
        const file = join(box.repo, '.tituskirch-skills.json');
        for (const [legacy, matches] of [
          [`GITHUB.COM${defaultPort}`, true],
          ['github.com:22', false]
        ] as const) {
          writeFileSync(file, JSON.stringify({ forgeHost: legacy }));
          snapshot(box);
          check(run, 'forgeHost', matches);
        }
      });
    }

    function stubProject(box: Sandbox, authority: string, web: string) {
      const project = {
        id: 1,
        full_name: repository,
        html_url: web,
        clone_url: `${web}.git`,
        ssh_url: ssh,
        fork: false
      };
      writeFileSync(
        join(box.repo, 'bin', 'gh'),
        `#!/bin/sh
case "$*" in
  'auth status --hostname ${authority}') exit 0 ;;
  'api repos/${repository} --hostname ${authority}') printf '%s\\n' '${JSON.stringify(project)}' ;;
  *) exit 1 ;;
esac
`,
        { mode: 0o755 }
      );
    }

    function check(
      run: ReturnType<typeof fixture>['run'],
      key: string,
      matches: boolean
    ) {
      const args = ['--forge', '--remote', 'origin'];
      const proof = run(...args);
      const recheck = run(...args, '--expect', proof.stdout);
      const status = matches
        ? 'matches; removable'
        : 'conflicts with verified destination';
      assert.equal(proof.status, 0, proof.stderr);
      assert.ok(proof.stderr.includes(`${key} ${status}`), proof.stderr);
      assert.equal(recheck.status, matches ? 0 : 16, recheck.stderr);
      assert.ok(recheck.stderr.includes(`${key} ${status}`), recheck.stderr);
    }
  });

  test('rejects a repository proof from another checkout', () => {
    const left = fixture();
    const right = fixture();
    const args = ['--forge', '--remote', 'origin'];
    for (const { git } of [left, right])
      git('remote', 'add', 'origin', 'https://github.com/octo/base.git');
    const proof = left.run(...args);
    assert.equal(proof.status, 0, proof.stderr);
    assert.equal(right.run(...args, '--expect', proof.stdout).status, 16);
  });
});

test('existing jq JSON input retains its scalar behavior before formatting', () => {
  const box = open(null);
  const json = '{"value":NaN}';
  writeFileSync(join(box.repo, '.tituskirch-skills.json'), json);
  snapshot(box);
  const jq = spawnSync('jq', ['-e', '.value | type == "number"'], {
    input: json
  });
  if (jq.status !== 0) return;
  const out = resolve(box, {}, box.resolver, [
    '--get',
    'value',
    '--default',
    'fallback'
  ]);
  assert.equal(out.status, 0, out.stderr);
  assert.equal(out.stdout, 'null\n');
});

test('a committed config is resolved in the format at its own revision', () => {
  const box = open(null);
  const root = join(box.repo, '.tituskirch-skills');
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.invalid',
        ...args
      ],
      { cwd: box.repo, encoding: 'utf8' }
    ).trim();
  writeFileSync(root + '.json', '{"work":false}');
  git('add', '.');
  git('commit', '-qm', 'JSON config');
  const json = git('rev-parse', 'HEAD');
  git('rm', root + '.json');
  writeFileSync(root + '.yml', 'work: false\n');
  git('add', '.');
  git('commit', '-qm', 'YAML config');
  writeFileSync(root + '.yaml', '{}\n');

  const read = (rev: string) =>
    resolve(box, {}, box.resolver, ['--revision', rev, '--with-provenance']);
  for (const rev of [json, 'HEAD']) {
    const result = read(rev);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(parse(result.stdout).config, {
      work: false,
      language: 'en'
    });
    assert.deepEqual(parse(result.stdout).keys, [
      { path: ['work'], layer: 'repo' },
      { path: ['language'], layer: 'default' }
    ]);
  }
  git('add', '.');
  git('commit', '-qm', 'Conflicting config');
  const conflict = read('HEAD');
  assert.equal(conflict.status, 12);
  assert.equal(conflict.stdout, '');
  assert.match(conflict.stderr, /conflicting repo config files/);
  assert.match(conflict.stderr, /\.tituskirch-skills\.yaml/);
  assert.match(conflict.stderr, /\.tituskirch-skills\.yml/);
});

test('YAML supports list entries, quoted punctuation and finite numbers', () => {
  const box = open(null);
  const snapshot = join(box.repo, 'snapshot');
  writeFileSync(
    snapshot,
    String.raw`---
list:
  - id: 123
    names: [O'Brien, "x, y", 'It''s # literal', 'yes', true, null]
  - -1.5e+2
  - {}
note: https://example.invalid/#value # comment
key#hash: 1
'key # literal: text': 2
"key # literal": 3
newline: "one\ntwo"
escapes: "\x61\u00e4\U0001F680"
...`
  );
  const out = resolve(box, {}, box.resolver, [
    '--document',
    '--repo',
    box.repo,
    '--format',
    'yaml',
    snapshot
  ]);
  assert.equal(out.status, 0, out.stderr);
  assert.deepEqual(parse(out.stdout), {
    list: [
      {
        id: 123,
        names: ["O'Brien", 'x, y', "It's # literal", 'yes', true, null]
      },
      -150,
      {}
    ],
    note: 'https://example.invalid/#value',
    'key#hash': 1,
    'key # literal: text': 2,
    'key # literal': 3,
    newline: 'one\ntwo',
    escapes: 'aä🚀'
  });
});

test('comment previews distinguish a literal replacement character from invalid UTF-8', () => {
  const box = open(null);
  const file = join(box.repo, 'private settings.yml');
  const preview = () =>
    resolve(box, {}, box.resolver, ['--comment-lines', file]);
  const start = '# private comment\nvalue: "';
  const end = '" # another comment\n';
  writeFileSync(file, start + '\uFFFD' + end);
  const valid = preview();
  assert.equal(valid.status, 0, valid.stderr);
  assert.equal(valid.stdout, '1\n2\n');

  writeFileSync(
    file,
    Buffer.concat([Buffer.from(start), Buffer.from([0xff]), Buffer.from(end)])
  );
  const invalid = preview();
  assert.equal(invalid.status, 12, invalid.stderr);
  assert.equal(invalid.stdout, '');
  assert.match(invalid.stderr, /invalid UTF-8/);
  assert.doesNotMatch(invalid.stderr, /private comment|another comment/);
});

test('colons in comments after YAML list scalars are ignored', () => {
  const box = open(null);
  writeFileSync(
    join(box.repo, '.tituskirch-skills.yml'),
    'verifyRefs:\n  - origin/dev # note: integration branch\n  - origin/main\t# note:\n'
  );
  snapshot(box);
  const out = resolve(box, {}, box.resolver, ['--get', 'verifyRefs']);
  assert.equal(out.status, 0, out.stderr);
  assert.equal(out.stdout, 'origin/dev\norigin/main\n');
});

test('invalid YAML refuses with a redacted diagnostic in every resolver mode', () => {
  const box = open(null);
  const file = join(box.repo, '.tituskirch-skills.yml');
  // All five modes parse the same layer before choosing their output.
  // Empty inputs must never fall back, and private values must stay redacted.
  const everyMode = [
    ['# empty', /empty document/],
    ['key: # comment', /implicit empty/],
    ['key # secret-value: value', /:1:1: comment before mapping colon/],
    ['outer:\n  key: 1\n  "key": secret-value', /duplicate key/],
    ['key:\n\tvalue: secret-value', /tab in indentation/],
    ['key: |\n  secret-value', /block scalar/],
    ['key: >\n  secret-value', /block scalar/],
    ['key: a\n  secret-value', /multi-line scalar/],
    ['key: [a,\n  secret-value]', /flow|multi-line/],
    ['key: &secret-value a', /anchor/],
    ['key: *secret-value', /alias/],
    ['key: !secret-value a', /tag/]
  ] as const;
  const syntax = [
    ['true: value', /non-string key/],
    [String.raw`key: "\uD800"`, /invalid Unicode escape/],
    [String.raw`key: "\xZZ"`, /unsupported double-quoted escape/],
    ['key: [[a]]', /nested.*flow collection/],
    ['key: {a: b}', /flow mapping/],
    ['key:\n  <<: {}', /merge key/],
    ['%YAML 1.2\n---\nkey: a', /directive/],
    ['key: a\n---\nkey: b', /additional document/],
    ['key: 1e9999', /non-finite number/],
    ...[
      'YeS',
      'off',
      '~',
      'False',
      'NULL',
      '0x1',
      '0o12',
      '012',
      '+1',
      '1:30',
      '2026-01-02'
    ].map((value) => [`key: ${value}`, /ambiguous plain scalar/] as const)
  ] as const;
  const modes = [
    [],
    ['--explain'],
    ['--with-provenance'],
    ['--attended'],
    ['--get', 'key', '--default', 'fallback']
  ];
  function check(source: string, reason: RegExp, probes: string[][]) {
    writeFileSync(file, source);
    snapshot(box);
    for (const args of probes) {
      const out = resolve(box, {}, box.resolver, args);
      assert.equal(out.status, 12, out.stderr || source);
      assert.equal(out.stdout, '');
      assert.ok(
        out.stderr.includes(`repo config HEAD:.tituskirch-skills.yml:`)
      );
      assert.match(out.stderr, reason);
      assert.doesNotMatch(out.stderr, /secret-value/);
      assert.match(
        out.stderr,
        /Stop and report this; never continue on defaults\.\n$/
      );
    }
  }
  for (const [source, reason] of everyMode) check(source, reason, modes);
  for (const [source, reason] of syntax) check(source, reason, [[]]);
});

describe('exit codes — the difference between "nothing to do" and "broken"', () => {
  test('an unborn repository has safe defaults', () => {
    const box = open(null);
    const run = resolve(box);
    assert.equal(run.status, 0);
    assert.deepEqual(parse(run.stdout), {
      language: 'en',
      work: { branch: 'worktree' }
    });
  });

  for (const args of [[], ['--explain'], ['--get', 'verify'], ['--attended']])
    test(`a config without jq stops ${args[0] ?? 'the plain call'} with exit 10 and the install command per system`, () => {
      const box = open('with-profiles.json');
      const run = resolve(
        box,
        { PATH: pathWithoutJq(box) },
        box.resolver,
        args
      );
      assert.equal(run.status, 10);
      assert.equal(run.stdout, '');
      assert.match(run.stderr, /jq is not installed/);
      assert.match(run.stderr, /^ +Windows: +winget install jqlang\.jq$/m);
      assert.match(run.stderr, /^ +macOS: +brew install jq$/m);
      assert.match(run.stderr, /^ +Linux: .*apt-get install jq/m);
    });

  // jq.exe ends its lines in CRLF unless it is told -b, which jq 1.6 on Linux does not know.
  for (const binary of [true, false])
    test(`a jq that writes CRLF ${binary ? 'uses binary mode' : 'and has no -b is called without it'}`, () => {
      const box = open(null);
      writeFileSync(
        join(box.repo, '.tituskirch-skills.json'),
        '{"work":{"branch":"branch:dev"}}'
      );
      snapshot(box);
      if (binary)
        writeFileSync(
          join(box.repo, '.tituskirch-skills.local.json'),
          '{"work":{"concurrency":2}}'
        );
      const real = execFileSync('sh', ['-c', 'command -v jq'], {
        encoding: 'utf8'
      }).trim();
      const bin = join(box.repo, '..', 'bin-crlf');
      mkdirSync(bin);
      writeFileSync(
        join(bin, 'jq'),
        `#!/bin/sh
case "$1" in
-b) ${binary ? `shift; exec ${real} "$@"` : 'exit 2'} ;;
-brn) ${binary ? `shift; exec ${real} -rn "$@"` : 'exit 2'} ;;
esac
out=$(${real} "$@"); status=$?
[ -z "$out" ] || printf '%s\\n' "$out" | sed "s/$/$(printf '\\r')/"
exit $status
`,
        { mode: 0o755 }
      );
      const get = (key: string) =>
        resolve(
          box,
          { PATH: `${bin}:${process.env.PATH ?? ''}` },
          box.resolver,
          ['--get', key]
        );
      if (binary) assert.equal(get('work.concurrency').stdout, '');
      const branch = get('work.branch');
      assert.equal(branch.status, 0, branch.stderr);
      assert.equal(branch.stdout.trim(), 'branch:dev');
    });

  // The message is all a reader gets: nothing beside the script lists the codes.
  const stops: [
    status: number,
    config: string,
    env: (box: Sandbox) => Record<string, string>
  ][] = [
    [10, '{}', (box) => ({ PATH: pathWithoutJq(box) })],
    [11, '{}', () => ({ TITUSKIRCH_SKILLS_PROFILE: 'typo' })],
    [12, '[]', () => ({})],
    [14, '{"work":{"labels":{"done":"x"}}}', () => ({})]
  ];
  for (const [status, config, env] of stops)
    test(`exit ${status} says what it means and that the run stops`, () => {
      const box = open(null);
      writeFileSync(join(box.repo, '.tituskirch-skills.json'), config);
      snapshot(box);
      const run = resolve(box, env(box), box.resolver, ['--check', 'labels']);
      assert.equal(run.status, status, run.stderr);
      assert.equal(run.stdout, '');
      assert.match(
        run.stderr,
        new RegExp(
          `^resolve-config: exit ${status} — .+ Stop and report this; never continue on defaults\\.$`,
          'm'
        )
      );
    });

  test('a wrong path is NOT mistaken for a missing jq', () => {
    // The reason 10 was chosen: `sh missing.sh` exits 2 on its own, so a low code
    // would make an unresolved path indistinguishable from an absent jq — and a
    // skill would silently proceed on defaults.
    const box = open('with-profiles.json');
    const run = resolve(
      box,
      {},
      join(box.skill, 'templates', 'does-not-exist.sh')
    );
    assert.notEqual(run.status, 0);
    assert.notEqual(run.status, 10, 'must not look like "no jq"');
  });

  // A file that exists is a config somebody wrote. Printing nothing for it reads, to every
  // caller, as "this repo has none" — and the skill then runs on its defaults.
  const broken: [name: string, content: string][] = [
    ['an empty file', ''],
    ['a file of whitespace', ' \n\t\n'],
    ['two JSON objects', '{"verify":"a"}\n{"verify":"b"}\n'],
    ['an array', '[{"verify":"a"}]\n'],
    ['a string', '"pnpm verify"\n'],
    ['text that is not JSON', '{ verify: pnpm verify\n']
  ];
  for (const [name, content] of broken)
    test(`${name} is exit 12 with no output, not an absent config`, () => {
      const box = open(null);
      writeFileSync(join(box.repo, '.tituskirch-skills.json'), content);
      snapshot(box);
      const run = resolve(box);
      assert.equal(run.status, 12, run.stderr);
      assert.equal(run.stdout, '');
      assert.match(run.stderr, /is not one JSON object/);
    });

  test('rejects duplicate JSON keys before reading permissions or limits', () => {
    const box = open(null);
    const file = join(box.repo, '.tituskirch-skills.json');
    for (const raw of [
      '{"work":{"refine":{"replaceBody":false,"replace\\u0042ody":true}}}',
      '{"work":false,"work":{"cap":4}}',
      '{"work":{"cap":1},"work":{"tracker":"github"}}',
      '{"links":[{"key":{},"key":[]}]}'
    ]) {
      writeFileSync(file, raw);
      snapshot(box);
      for (const mode of ['--grant-evidence', '--task-limits', '--document']) {
        const run = resolve(box, {}, box.resolver, [mode]);
        assert.equal(run.status, 12, mode + run.stderr);
        assert.equal(run.stdout, '');
        assert.match(run.stderr, /unique keys/);
      }
    }
    writeFileSync(file, '{"a":[{"key":1},{"key":2}],"b":{"key":1}}');
    snapshot(box);
    assert.equal(resolve(box, {}, box.resolver, ['--document']).status, 0);
  });

  test('one object still resolves, whatever whitespace surrounds it', () => {
    const box = open(null);
    writeFileSync(
      join(box.repo, '.tituskirch-skills.json'),
      '\n\n  {"verify":"pnpm verify"}\n\n'
    );
    snapshot(box);
    const run = resolve(box, {}, box.resolver, ['--committed-only']);
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(JSON.parse(run.stdout), { verify: 'pnpm verify' });
  });
});

describe('--get reads one key', () => {
  const config = {
    work: {
      branch: 'branch:dev',
      cap: 5,
      diagnosingBugs: false,
      feedback: null
    },
    commit: { scopeVocab: ['api', 'web app'], scopes: [] },
    issue: { local: { dir: 'items' } },
    release: false
  };
  const box = open(null);
  writeFileSync(
    join(box.repo, '.tituskirch-skills.json'),
    JSON.stringify(config)
  );
  snapshot(box);
  const get = (key: string, ...rest: string[]) => {
    const run = resolve(box, {}, box.resolver, ['--get', key, ...rest]);
    assert.equal(run.status, 0, run.stderr);
    return run.stdout;
  };

  test('a set value wins over the default, whatever its type', () => {
    assert.equal(get('work.branch', '--default', 'worktree'), 'branch:dev\n');
    assert.equal(get('work.cap', '--default', '8'), '5\n');
    assert.equal(
      get('issue.local'),
      '{"dir":"items"}\n',
      'an object is one line of JSON'
    );
  });

  test('false is an answer, and only an absent or null key takes the default', () => {
    assert.equal(get('work.diagnosingBugs', '--default', 'true'), 'false\n');
    assert.equal(get('release', '--default', 'on'), 'false\n');
    assert.equal(get('work.labels.approved', '--default', 'ai: x'), 'ai: x\n');
    assert.equal(get('work.feedback', '--default', 'issue'), 'issue\n');
    assert.equal(get('work.concurrency'), '', 'no default prints nothing');
  });

  test('a key below a section that is off is absent, not an error', () => {
    assert.equal(get('release.promote', '--default', 'auto'), 'auto\n');
    assert.equal(get('work.branch.name', '--default', 'x'), 'x\n');
  });

  test('an array prints one entry per line, and an empty one is not absent', () => {
    assert.equal(get('commit.scopeVocab'), 'api\nweb app\n');
    assert.equal(get('commit.scopes', '--default', 'auto'), '');
  });

  test('a config that does not resolve prints no default', () => {
    const broken = open(null);
    writeFileSync(join(broken.repo, '.tituskirch-skills.json'), '[]');
    snapshot(broken);
    const run = resolve(broken, {}, broken.resolver, [
      '--get',
      'work.branch',
      '--default',
      'worktree'
    ]);
    assert.equal(run.status, 12);
    assert.equal(run.stdout, '');
  });

  // Taken for a config path, a misspelt option would find no file there and exit 0 with
  // nothing, which reads as a repo without a config.
  for (const args of [
    ['--get'],
    ['--repo'],
    ['--replace-layer', 'repo'],
    ['--check', 'oops'],
    ['--forge-legacy'],
    ['--get', 'work.branch', '--default'],
    ['--default', 'x'],
    ['--gett', 'work.branch'],
    ['--explain', '--get', 'work.branch']
  ])
    test(`${args.join(' ')} is a usage error`, () => {
      const run = resolve(box, {}, box.resolver, args);
      assert.equal(run.status, 2, run.stderr);
      assert.equal(run.stdout, '');
      assert.match(run.stderr, /resolve-config: /);
    });
});

describe('installed in isolation', () => {
  test('the resolver works from a skill copied out of the repo', () => {
    // The copy has no repo root above it, so anything reaching outside the skill
    // folder would fail here — which is the whole point of the arrangement.
    const box = open('with-profiles.json', 'repo/atomic-commit');
    snapshot(box);
    const run = resolve(box);
    assert.equal(run.status, 0);
    assert.equal(parse(run.stdout).language, 'en');
  });

  test('every skill shipping a resolver resolves identically', () => {
    const paths = [
      'work/implement-issue',
      'work/review-issue-queue',
      'repo/merge-deps',
      'docs/write-docs',
      'meta/update-tituskirch-skills'
    ];
    const results = paths.map((p) => {
      const box = open('with-profiles.json', p);
      snapshot(box);
      return resolve(box, { CI: 'true' }).stdout;
    });
    const first = results[0];
    assert.ok(first, 'at least one skill must resolve');
    for (const out of results) {
      assert.deepEqual(parse(out), parse(first), 'copies must not drift');
    }
  });
});

// The block is mirrored into every skill that reads the config and drift-checked against its
// source, and the resolver beside it is copied byte-exact. Nothing in either check holds the
// block honest about the script, so the recipe it prints is run here as a reader would run it.
describe('the recipe in the config block', () => {
  const block = readFileSync(join(ROOT, 'scripts', 'config-block.md'), 'utf8');
  const recipe = /```sh\n([\s\S]*?)```/.exec(block)?.[1];

  const follow = (
    box: Sandbox,
    env: Record<string, string> = {},
    key = 'work.branch'
  ) => {
    assert.ok(recipe, 'the block shows no recipe');
    const filled = recipe
      .replace('/absolute/path/to/this/skill', `'${box.skill}'`)
      .replace('section.key', key);
    assert.notEqual(filled, recipe, 'the recipe has blanks to fill');
    const run = spawnSync(
      'sh',
      [
        '-c',
        `${filled}\nprintf '%s\\n' "$resolved" "$value" "$attended" | tr -d ' \\n' && echo`
      ],
      {
        cwd: box.repo,
        encoding: 'utf8',
        env: {
          PATH: process.env.PATH ?? '',
          HOME: process.env.HOME ?? '',
          XDG_CONFIG_HOME: box.xdg,
          ...env
        }
      }
    );
    return { status: run.status, stdout: run.stdout, stderr: run.stderr };
  };

  test('sets the whole config, one key and attended', () => {
    const box = open(null);
    writeFileSync(
      join(box.repo, '.tituskirch-skills.json'),
      '{"work":{"branch":"branch:dev"},"attended":false}'
    );
    snapshot(box);
    assert.equal(
      follow(box).stdout,
      '{"work":{"branch":"branch:dev"},"language":"en"}branch:devtrue\n'
    );
    assert.equal(
      follow(box, {}, 'work.cap').stdout,
      '{"work":{"branch":"branch:dev"},"language":"en"}thedefaulttrue\n'
    );
  });

  test('takes the defaults where the repo has no config', () => {
    assert.equal(
      follow(open(null)).stdout,
      '{"language":"en","work":{"branch":"worktree"}}worktreetrue\n'
    );
  });

  test('ends with the resolver’s status and message where it stops', () => {
    const box = open('with-profiles.json');
    const run = follow(box, { TITUSKIRCH_SKILLS_PROFILE: 'typo' });
    assert.equal(run.status, 11);
    assert.equal(run.stdout, '');
    assert.match(run.stderr, /unset TITUSKIRCH_SKILLS_PROFILE/);
  });
});

// `--get` prints a string and a one-entry list alike, so the gate recipe has to tell them apart.
describe('the gate recipe reads verifyRefs', () => {
  const fenced = (file: string, start: string) => {
    const text = readFileSync(join(ROOT, 'scripts', file), 'utf8');
    const found = [...text.matchAll(/```sh\n([\s\S]*?)```/g)]
      .map((m) => m[1] ?? '')
      .find((body) => body.includes(start));
    assert.ok(found, `${file} shows no recipe with ${start}`);
    return found;
  };

  /** Both printed recipes in order, with a runner that only prints the refs it was handed. */
  const gate = (
    config?: string,
    jq = true,
    node = 'v22.14.0',
    local?: string,
    detectable = true
  ) => {
    const box = open(null);
    if (detectable)
      writeFileSync(
        join(box.repo, 'package.json'),
        '{"scripts":{"test":"node --test"}}'
      );
    if (config !== undefined)
      writeFileSync(join(box.repo, '.tituskirch-skills.json'), config);
    snapshot(box);
    if (local !== undefined)
      writeFileSync(join(box.repo, '.tituskirch-skills.local.json'), local);
    writeFileSync(
      join(box.skill, 'templates', 'verify-run.sh'),
      '#!/bin/sh\n# skill-capability: verify-run 1\necho ran\nwhile [ $# -gt 0 ]; do [ "$1" != --ref ] || echo "$2"; shift; done\n'
    );
    const script = [
      'skill=$1',
      'scratch=$2',
      fenced('verify-block.md', '--with-provenance'),
      'sha=HEAD',
      fenced('verify-block.md', '--commit "$sha"').replace(
        '\nnode=\n',
        `\nnode=${node}\n`
      ),
      'status=$?; [ "$refs_layer" != local ] || echo repo-local; exit "$status"'
    ].join('\n');
    return spawnSync(
      '/bin/sh',
      ['-c', script, 'sh', box.skill, dirname(box.repo)],
      {
        cwd: box.repo,
        encoding: 'utf8',
        env: {
          PATH: jq ? (process.env.PATH ?? '') : pathWithoutJq(box),
          HOME: process.env.HOME ?? '',
          XDG_CONFIG_HOME: box.xdg
        }
      }
    );
  };

  for (const value of [
    '"origin/main"',
    '""',
    'false',
    '1',
    '{}',
    '[1]',
    '["main\\nother"]'
  ])
    test(`${value} is no list, so the gate is unavailable and nothing runs`, () => {
      const run = gate(`{"verifyRefs":${value}}`);
      assert.equal(run.status, 1);
      assert.equal(run.stdout, '');
      assert.match(run.stderr, /gate unavailable: verifyRefs/);
    });

  test('a list hands over each ref; absent, null and empty hand over none', () => {
    const refs = (config?: string, jq?: boolean) => {
      const run = gate(config, jq);
      assert.equal(run.status, 0, run.stderr);
      return run.stdout;
    };
    assert.equal(
      refs('{"verifyRefs":["origin/dev","origin/main"]}'),
      'ran\norigin/dev\norigin/main\n'
    );
    for (const config of ['{}', '{"verifyRefs":null}', '{"verifyRefs":[]}'])
      assert.equal(refs(config), 'ran\n', config);
    assert.equal(refs(), 'ran\n', 'no config file');
    assert.equal(gate(undefined, false).status, 10);
  });

  test('no command and no detected project checks cannot produce a pass', () => {
    const result = gate('{}', true, 'v22.14.0', undefined, false);
    assert.equal(result.status, 3, result.stderr);
    assert.equal(result.stdout, '');
    assert.match(
      result.stderr,
      /gate unavailable: no project verification command/
    );
  });

  test('a Node version nobody filled in stops before the runner', () => {
    const run = gate(undefined, true, '');
    assert.notEqual(run.status, 0);
    assert.equal(run.stdout, '');
  });

  test('the gate ignores repo-local refs, including an explicit empty override', () => {
    const config = '{"verifyRefs":["origin/main"]}';
    const run = gate(config, true, 'v22.14.0', '{"verifyRefs":["origin/dev"]}');
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stdout, 'ran\norigin/main\n');

    const cleared = gate(config, true, 'v22.14.0', '{"verifyRefs":[]}');
    assert.equal(cleared.status, 0, cleared.stderr);
    assert.equal(cleared.stdout, 'ran\norigin/main\n');
  });
});

describe('--attended answers whether a human is there', () => {
  const attended = (
    config: unknown,
    env: (box: Sandbox) => Record<string, string> = () => ({})
  ) => {
    const box = open(null);
    if (config !== undefined)
      writeFileSync(
        join(box.repo, '.tituskirch-skills.json'),
        JSON.stringify(config)
      );
    snapshot(box);
    return resolve(box, env(box), box.resolver, ['--attended']);
  };
  const answer = (...args: Parameters<typeof attended>) => {
    const run = attended(...args);
    assert.equal(run.status, 0, run.stderr);
    return run.stdout;
  };

  test('base config cannot set attendance', () => {
    assert.equal(answer({ attended: false }), 'true\n');
    assert.equal(answer({ attended: true }), 'true\n');
    assert.equal(answer({ attended: null }), 'true\n');
    assert.equal(answer({ language: 'de' }), 'true\n', 'absent is attended');
  });

  // Attended is the one answer that has an unattended session wait for input nobody gives.
  test('a config that cannot be read answers nothing instead of attended', () => {
    const unread = attended({ attended: false }, (box) => ({
      PATH: pathWithoutJq(box)
    }));
    assert.equal(unread.status, 10);
    assert.equal(unread.stdout, '');
    const broken = attended([{ attended: false }]);
    assert.equal(broken.status, 12);
    assert.equal(broken.stdout, '');
  });
});

describe('private settings and approval evidence', () => {
  const writeGlobal = (box: Sandbox, config: unknown) => {
    const dir = join(box.xdg, 'tituskirch-skills');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'config.json'), JSON.stringify(config));
  };
  const writeLocal = (box: Sandbox, config: unknown, repo = box.repo) =>
    writeFileSync(
      join(repo, '.tituskirch-skills.local.json'),
      JSON.stringify(config)
    );
  test('external review clears bots only from the governing repository allowlist', () => {
    const skill = join(ROOT, 'skills/repo/review-external-pr');
    const reference = readFileSync(join(skill, 'REFERENCE.md'), 'utf8');
    const block = (name: string) => {
      const start = reference.indexOf(`# ${name}:begin`);
      const end = reference.indexOf(`# ${name}:end`);
      assert.ok(start >= 0 && end > start, `missing ${name} recipe`);
      return reference.slice(start, end);
    };
    const box = open(null);
    const config = join(box.repo, '.tituskirch-skills.json');
    const git = (...args: string[]) =>
      execFileSync(
        'git',
        [
          '-c',
          'user.name=Test',
          '-c',
          'user.email=test@example.invalid',
          ...args
        ],
        {
          cwd: box.repo,
          encoding: 'utf8'
        }
      ).trim();
    const commit = (configValue: object) => {
      writeFileSync(config, JSON.stringify(configValue));
      git('add', config);
      git('commit', '-qm', 'config');
      return git('rev-parse', 'HEAD');
    };
    const bots = [{ id: 123, login: 'test[bot]' }];
    writeGlobal(box, { trust: { test: 'manual' }, trustedBots: bots });
    const without = commit({});
    const withBot = commit({ trustedBots: bots });
    const manual = commit({ trust: { test: 'manual' } });
    const review = (governing: string, selected: object = {}) =>
      spawnSync(
        'sh',
        [
          '-c',
          `${block('trust-config')}\nprintf '%s\\n' "$policy"\n${block('review-author')}`
        ],
        {
          cwd: box.repo,
          encoding: 'utf8',
          env: {
            PATH: process.env.PATH ?? '',
            XDG_CONFIG_HOME: box.xdg,
            ...checkoutRuntime(skill),
            skill,
            governing,
            resolved: JSON.stringify(selected),
            author_type: 'Bot',
            author_id: '123'
          }
        }
      );
    const onlyGlobal = review(without);
    assert.equal(onlyGlobal.stdout.trim(), 'authority', onlyGlobal.stderr);
    assert.equal(onlyGlobal.status, 1, onlyGlobal.stderr);
    const allowed = review(withBot);
    assert.equal(allowed.stdout.trim(), 'authority', allowed.stderr);
    assert.equal(allowed.status, 0, allowed.stderr);
    const tightened = review(without, {
      trust: { test: 'manual' },
      trustedBots: bots
    });
    assert.equal(tightened.stdout.trim(), 'manual', tightened.stderr);
    assert.equal(tightened.status, 1, tightened.stderr);
    const pushed = review(manual, { trust: { test: 'authority' } });
    assert.equal(pushed.stdout.trim(), 'manual', pushed.stderr);
    assert.equal(pushed.status, 1, pushed.stderr);
  });

  test('even malformed or tracked personal files and dirty grants cannot change the committed evidence', () => {
    const box = open(null);
    const file = join(box.repo, '.tituskirch-skills.json');
    const config = {
      issue: { tracker: 'linear' },
      work: { refine: { append: true, replaceBody: false }, cap: 3 },
      verifyRefs: ['origin/dev']
    };
    writeFileSync(file, JSON.stringify(config));
    writeLocal(box, { work: { cap: 1 } });
    snapshot(box);
    writeGlobal(box, {
      work: { refine: { replaceBody: true } },
      language: 'fr',
      taskAllowance: 1
    });
    writeFileSync(join(box.xdg, 'tituskirch-skills', 'config.yaml'), 'broken');
    writeFileSync(join(box.repo, '.tituskirch-skills.local.yml'), '!!broken');
    writeFileSync(file, '{"work":{"refine":{"replaceBody":true}}}');
    const read = (...args: string[]) =>
      resolve(box, { CI: 'true' }, box.resolver, args);
    const evidence = read('--grant-evidence');
    assert.equal(evidence.status, 0, evidence.stderr);
    const effective = {
      ...config,
      language: 'en',
      work: { ...config.work, branch: 'worktree', tracker: 'linear' }
    };
    assert.deepEqual(parse(evidence.stdout), {
      committed: config,
      config: effective
    });
    assert.deepEqual(parse(read('--committed-only').stdout), config);
    assert.deepEqual(parse(read('--task-limits').stdout), {
      taskAllowance: null,
      work: 3,
      mergeDeps: null,
      triageInbox: null,
      disabled: []
    });
    const provenance = parse(read('--with-provenance').stdout);
    assert.deepEqual(provenance.config, effective);
    assert.deepEqual(provenance.keys, parse(read('--explain').stdout).keys);
    assert.ok(
      (provenance.keys as { sourcePath?: string[] }[]).some(
        (k) => k.sourcePath?.join('.') === 'issue.tracker'
      )
    );
    assert.doesNotMatch(read('--explain').stdout, /linear|origin\/dev/);
    assert.equal(read('--grant-evidence', file).status, 2);
    assert.equal(read('--get', 'language', file).status, 2);
    assert.equal(read('--revision', 'unknown').status, 1);
  });
});

// Only commit inside disposable fixture repositories.
function fixtureGit(box: Sandbox, ...args: string[]) {
  return execFileSync(
    'git',
    [
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.invalid',
      '-c',
      'commit.gpgsign=false',
      ...args
    ],
    { cwd: box.repo, encoding: 'utf8' }
  ).trim();
}

function snapshot(box: Sandbox) {
  fixtureGit(box, 'add', '.');
  fixtureGit(box, 'commit', '--allow-empty', '-qm', 'Project snapshot');
}

function detect(box: Sandbox, ...args: string[]) {
  const run = resolve(
    box,
    {
      HOME: box.xdg,
      CI: 'true',
      PATH: join(box.repo, 'bin') + ':' + process.env.PATH
    },
    box.resolver,
    ['--detect', ...args]
  );
  assert.equal(run.status, 0, run.stderr);
  return JSON.parse(run.stdout) as {
    values: Record<string, unknown>;
    sources: Record<string, string>;
    unresolved: string[];
    holds: Record<string, string[]>;
    notices: string[];
  };
}

describe('project detection', () => {
  test('an empty config is optional and inspecting scripts, clients and redirects runs nothing', () => {
    const box = open(null);
    const bin = join(box.repo, 'bin');
    mkdirSync(bin);
    for (const cmd of ['pnpm', 'npm', 'gh', 'glab', 'make'])
      writeFileSync(join(bin, cmd), '#!/bin/sh\ntouch ran\nexit 1\n', {
        mode: 0o755
      });
    writeFileSync(
      join(box.repo, 'package.json'),
      JSON.stringify({
        scripts: { verify: 'touch ran', test: 'false' },
        homepage: 'https://example.test'
      })
    );
    writeFileSync(join(box.repo, 'pnpm-lock.yaml'), '');
    writeFileSync(
      join(box.repo, 'mkdocs.yml'),
      'site_url: https://docs.example.test/guide/\n'
    );
    snapshot(box);
    fixtureGit(
      box,
      'remote',
      'add',
      'origin',
      'https://user:secret@github.com/org/repo.git'
    );
    fixtureGit(box, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
    fixtureGit(
      box,
      'symbolic-ref',
      'refs/remotes/origin/HEAD',
      'refs/remotes/origin/main'
    );
    const before = detect(box);
    assert.deepEqual(before.values, {
      toolchain: 'pnpm',
      verify: 'pnpm run verify',
      forge: 'github',
      'docs.url': 'https://docs.example.test/guide/',
      language: 'en',
      'work.branch': 'worktree',
      'pr.base': 'main'
    });
    assert.deepEqual(before.unresolved, []);
    assert.equal(before.sources.verify, 'package.json#scripts.verify');
    assert.doesNotMatch(JSON.stringify(before), /secret|touch ran/);
    const file = join(box.repo, '.tituskirch-skills.json');
    writeFileSync(file, '{}');
    snapshot(box);
    assert.deepEqual(detect(box), before);
    writeFileSync(file, '{"issue":{"language":"de"},"pr":{"base":"dev"}}');
    snapshot(box);
    const after = detect(box);
    assert.equal(after.sources['pr.base'], 'repo');
    assert.deepEqual(after.values, { ...before.values, 'pr.base': 'dev' });
    assert.equal(existsSync(join(box.repo, 'ran')), false);
  });

  test('incompatible package managers and remotes leave choices unresolved', () => {
    const box = open(null);
    writeFileSync(
      join(box.repo, 'package.json'),
      '{"scripts":{"test":"touch ran"},"homepage":"https://example.test"}'
    );
    for (const lock of ['pnpm-lock.yaml', 'yarn.lock'])
      writeFileSync(join(box.repo, lock), '');
    for (const name of ['origin', 'fork'])
      fixtureGit(
        box,
        'remote',
        'add',
        name,
        'git@github.com:org/' + name + '.git'
      );
    snapshot(box);
    assert.deepEqual(detect(box).unresolved.sort(), [
      'docs.url',
      'forge',
      'pr.base',
      'toolchain',
      'verify'
    ]);
    assert.equal(existsSync(join(box.repo, 'ran')), false);
  });

  test('dev on the remote is the detected base, whatever the remote HEAD names', () => {
    const box = open(null);
    snapshot(box);
    const ref = (name: string) => `refs/remotes/origin/${name}`;
    const base = (...args: string[]) => {
      const { values, sources } = detect(box, ...args);
      return [values['pr.base'] ?? null, sources['pr.base'] ?? null];
    };
    fixtureGit(box, 'remote', 'add', 'origin', 'git@github.com:org/repo.git');
    fixtureGit(box, 'update-ref', ref('main'), 'HEAD');
    fixtureGit(box, 'update-ref', ref('dev/next'), 'HEAD');
    assert.deepEqual(base(), [null, null]);
    fixtureGit(box, 'symbolic-ref', ref('HEAD'), ref('main'));
    assert.deepEqual(base(), ['main', 'remote HEAD']);
    fixtureGit(box, 'update-ref', '-d', ref('dev/next'));
    fixtureGit(box, 'update-ref', ref('dev'), 'HEAD');
    assert.deepEqual(base(), ['dev', 'remote dev']);
    assert.deepEqual(base('--committed-only'), [null, null]);
    fixtureGit(box, 'symbolic-ref', '-d', ref('HEAD'));
    assert.deepEqual(base(), ['dev', 'remote dev']);
    writeFileSync(
      join(box.repo, '.tituskirch-skills.json'),
      '{"pr":{"base":"next"}}'
    );
    snapshot(box);
    assert.deepEqual(base(), ['next', 'repo']);
    writeFileSync(join(box.repo, '.tituskirch-skills.json'), '{}');
    snapshot(box);
    fixtureGit(box, 'remote', 'add', 'fork', 'git@github.com:me/repo.git');
    assert.deepEqual(base(), [null, null]);
  });

  test('attendance requires an explicit invocation signal even on CI', () => {
    const box = open(null);
    const ask = (env: Record<string, string>) =>
      resolve(box, { CI: 'true', ...env }, box.resolver, ['--attended']);
    assert.equal(ask({}).stdout, 'true\n');
    assert.equal(ask({ TITUSKIRCH_SKILLS_UNATTENDED: '1' }).stdout, 'false\n');
    assert.equal(ask({ TITUSKIRCH_SKILLS_UNATTENDED: '0' }).stdout, 'true\n');
    assert.equal(ask({ TITUSKIRCH_SKILLS_UNATTENDED: 'true' }).status, 2);
    for (const selector of ['', 'leftover'])
      assert.equal(ask({ TITUSKIRCH_SKILLS_PROFILE: selector }).status, 11);
  });
});

test('setup decodes a single file before the first commit and detects conversion gaps and conflicts', () => {
  const box = open(null);
  const stem = join(box.repo, '.tituskirch-skills');
  const raw = (...args: string[]) =>
    resolve(box, {}, box.resolver, ['--document', '--repo', box.repo, ...args]);
  const key = execFileSync('git', ['hash-object', '--stdin'], {
    cwd: box.repo,
    input: stem + '\n',
    encoding: 'utf8'
  }).trim();
  const storage = join(
    box.repo,
    '.git',
    'tituskirch-skills',
    'config-conversion',
    key
  );
  mkdirSync(storage, { recursive: true });
  writeFileSync(join(storage, 'pending'), '');
  assert.equal(raw().status, 12);
  writeFileSync(stem + '.yaml', '# legacy\nprofiles: {} # note\n');
  assert.deepEqual(parse(raw().stdout), { profiles: {} });
  assert.equal(
    resolve(box, {}, box.resolver, [
      '--comment-lines',
      '--format',
      'yaml',
      stem + '.yaml'
    ]).stdout,
    '1\n2\n'
  );
  writeFileSync(stem + '.json', '{}');
  assert.equal(raw().status, 12);
  assert.deepEqual(parse(raw('--format', 'json', stem + '.json').stdout), {});
  assert.equal(raw(stem + '.json', stem + '.yaml').status, 2);
});

test('a symlink cannot impersonate a regular committed config blob', () => {
  const box = open(null);
  symlinkSync(
    '{"trust":{"test":"authority"}}',
    join(box.repo, '.tituskirch-skills.json')
  );
  snapshot(box);
  assert.equal(resolve(box, {}, box.resolver, ['--grant-evidence']).status, 12);
});

describe('migration boundaries', () => {
  const read = (box: Sandbox, ...args: string[]) =>
    resolve(box, {}, box.resolver, args);
  const configured = (config: unknown) => {
    const box = open(null);
    writeFileSync(
      join(box.repo, '.tituskirch-skills.json'),
      JSON.stringify(config)
    );
    snapshot(box);
    return box;
  };
  test('lost policy and bounds block their own actions even in combined or committed-only calls', () => {
    const box = configured({
      agents: { 'implement-issue': false },
      attended: false,
      maintainRepo: {
        schedule: { 'update-deps': { days: 7 }, 'merge-deps': false }
      },
      work: {
        parallel: false,
        concurrency: 1,
        loop: { maxWait: 20 },
        lock: { staleAfter: 900 },
        review: {
          timeout: 2400,
          maxRounds: 2,
          hardCap: 4,
          githubLabelMirror: false
        },
        refine: { scope: [{ store: 'secret' }], append: true },
        labels: { repo: false, approved: 'custom', hold: false },
        priorityLabels: [
          'priority: urgent',
          'priority: high',
          'priority: medium',
          'priority: low'
        ]
      },
      release: { head: 'dev' }
    });
    const report = detect(box);
    assert.deepEqual(report.holds, {
      launch: ['agents'],
      write: ['attended'],
      work: [
        'work.concurrency',
        'work.loop.maxWait',
        'work.lock.staleAfter',
        'work.parallel'
      ],
      review: [
        'work.review.hardCap',
        'work.review.maxRounds',
        'work.review.timeout'
      ],
      refine: ['work.refine.scope'],
      release: ['release.head'],
      labels: ['work.priorityLabels', 'work.labels.approved'],
      maintenance: ['maintainRepo.schedule.update-deps']
    });
    for (const action of ['all', ...Object.keys(report.holds)]) {
      const run = read(
        box,
        '--committed-only',
        '--revision',
        'HEAD',
        '--check',
        'verify',
        '--check',
        action,
        '--get',
        'verify',
        '--default',
        'fallback'
      );
      assert.equal(run.status, 14, run.stderr);
      assert.equal(run.stdout, '');
      assert.match(run.stderr, /HOLD.*update-tituskirch-skills/);
      assert.doesNotMatch(run.stderr, /secret|custom/);
    }
    const ok = read(
      box,
      '--check',
      'docs',
      '--check',
      'prune',
      '--committed-only'
    );
    assert.equal(ok.status, 0, ok.stderr);
    assert.deepEqual(parse(ok.stdout), {
      maintainRepo: { schedule: { 'merge-deps': false } },
      work: {
        review: { githubLabelMirror: false },
        refine: { append: true },
        labels: { repo: false, hold: false }
      },
      release: {}
    });
    assert.equal(read(box, '--grant-evidence').status, 14);
  });
  test('routine tuning is reported and cannot override preserved decisions', () => {
    const box = configured({
      docs: { preset: 'api', render: 'old' },
      pruneBranches: { age: 30, protect: ['dev'] },
      work: {
        parallel: true,
        admission: 'fixed',
        loop: { mode: 'auto', wait: 50 },
        tracker: 'local',
        diagnosingBugs: false
      },
      issue: { tracker: 'github' },
      grilling: false,
      release: false
    });
    const result = read(box, '--check', 'all', '--with-provenance');
    assert.equal(result.status, 0, result.stderr);
    const report = parse(result.stdout);
    assert.deepEqual(report.holds, {});
    assert.deepEqual(report.notices, [
      'docs.preset',
      'docs.render',
      'pruneBranches.age',
      'work.admission',
      'work.loop.mode',
      'work.loop.wait',
      'work.parallel'
    ]);
    assert.deepEqual(report.config, {
      language: 'en',
      docs: {},
      pruneBranches: { protect: ['dev'] },
      work: { branch: 'worktree', tracker: 'local', diagnosingBugs: false },
      issue: { tracker: 'github' },
      grilling: false,
      release: false
    });
  });
  test('a profile never activates, including on CI, or silently drops a ceiling', () => {
    const box = configured({
      profiles: { ci: { work: { cap: 1 }, language: 'fr', attended: false } }
    });
    const result = resolve(box, { CI: 'true' }, box.resolver, [
      '--with-provenance'
    ]);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(parse(result.stdout).config, {
      language: 'en',
      work: { branch: 'worktree' }
    });
    assert.equal(read(box, '--check', 'work').status, 14);
    for (const args of [
      [],
      ['--grant-evidence'],
      ['--attended'],
      ['--forge'],
      ['--detect'],
      ['--task-limits']
    ]) {
      const blocked = resolve(
        box,
        { TITUSKIRCH_SKILLS_PROFILE: 'ci' },
        box.resolver,
        args
      );
      assert.equal(blocked.status, 11);
      assert.equal(blocked.stdout, '');
      assert.match(blocked.stderr, /unset TITUSKIRCH_SKILLS_PROFILE/);
    }
  });
  test('limits preserve stage decisions, never default over invalid caps', () => {
    const box = configured({
      taskAllowance: 7,
      work: { cap: 4 },
      triageInbox: { cap: 3 },
      mergeDeps: { cap: 2 }
    });
    assert.deepEqual(parse(read(box, '--task-limits').stdout), {
      taskAllowance: 7,
      work: 4,
      triageInbox: 3,
      mergeDeps: 2,
      disabled: []
    });
    const disabled = configured({
      work: false,
      triageInbox: false,
      mergeDeps: false,
      issue: { tracker: 'local' },
      docs: false,
      pr: false
    });
    assert.deepEqual(parse(read(disabled, '--task-limits').stdout), {
      taskAllowance: null,
      work: null,
      triageInbox: null,
      mergeDeps: null,
      disabled: ['work', 'triageInbox', 'mergeDeps']
    });
    assert.deepEqual(parse(read(disabled).stdout), {
      language: 'en',
      work: false,
      triageInbox: false,
      mergeDeps: false,
      issue: { tracker: 'local' },
      docs: false,
      pr: false
    });
    for (const cap of [0, null, '1', false, -1, 1.2]) {
      const out = read(configured({ work: { cap } }), '--task-limits');
      assert.notEqual(out.status, 0);
      assert.match(out.stderr, /work.cap must be a positive integer/);
      assert.equal(out.stdout, '');
    }
  });
});

test('sources distinguish detected checks, grants and committed overrides at each revision', () => {
  const box = open(null);
  const pkg = join(box.repo, 'Cargo.toml');
  writeFileSync(
    pkg,
    '[package]\ndocumentation = "https://docs.example.test/rust/"\n' +
      '[dependencies]\ndocumentation = "https://other.example.test/"\n'
  );
  writeFileSync(join(box.repo, 'Cargo.lock'), '');
  snapshot(box);
  const config = join(box.repo, '.tituskirch-skills.json');
  writeFileSync(
    config,
    '{"issue":{"language":"de"},"pr":{"base":"dev"},"verify":"custom","docs":false}'
  );
  snapshot(box);
  writeFileSync(pkg, 'broken');
  const read = (...args: string[]) => resolve(box, {}, box.resolver, args);
  const expected = {
    language: 'en',
    work: { branch: 'worktree' },
    verify: 'cargo test --locked',
    docs: { url: 'https://docs.example.test/rust/' }
  };
  const rev = ['--revision', 'HEAD^'];
  assert.deepEqual(parse(read(...rev, '--grant-evidence').stdout), {
    committed: {},
    config: expected
  });
  const provenance = parse(read(...rev, '--with-provenance').stdout);
  assert.deepEqual(provenance.config, expected);
  assert.deepEqual(provenance.keys, [
    { path: ['verify'], layer: 'detected' },
    { path: ['docs', 'url'], layer: 'detected' },
    { path: ['language'], layer: 'default' },
    { path: ['work', 'branch'], layer: 'default' }
  ]);
  assert.deepEqual(parse(read(...rev, '--committed-only').stdout), {});
  assert.deepEqual(parse(read().stdout), {
    language: 'en',
    work: { branch: 'worktree' },
    issue: { language: 'de' },
    pr: { base: 'dev' },
    verify: 'custom',
    docs: false
  });
  assert.deepEqual(detect(box, '--committed-only').values, {
    'pr.base': 'dev',
    verify: 'custom'
  });
});

test('a configured command cannot silently verify nothing', () => {
  for (const bad of [
    { verify: '  ' },
    { verifyTiers: [{ name: 'lite', paths: ['*.md'], verify: '\t' }] },
    { mergeDeps: { verify: '\n' } }
  ]) {
    const box = open(null);
    writeFileSync(
      join(box.repo, '.tituskirch-skills.json'),
      JSON.stringify(bad)
    );
    snapshot(box);
    for (const args of [[], ['--get', 'verify'], ['--check', 'verify']]) {
      const read = resolve(box, {}, box.resolver, args);
      assert.notEqual(read.status, 0);
      assert.match(read.stderr, /nonblank/);
    }
  }
});

test('unknown maintenance names hold only maintenance', () => {
  const box = open(null);
  writeFileSync(
    join(box.repo, '.tituskirch-skills.json'),
    JSON.stringify({
      maintainRepo: { schedule: { unknown: true, 'update-deps': true } }
    })
  );
  snapshot(box);
  assert.deepEqual(detect(box).holds, {
    maintenance: ['maintainRepo.schedule.unknown']
  });
  assert.equal(
    resolve(box, {}, box.resolver, ['--check', 'maintenance']).status,
    14
  );
  assert.equal(resolve(box, {}, box.resolver, ['--check', 'labels']).status, 0);
});

test('invalid routing switches cannot silently fall back to direct intake', () => {
  for (const triage of [true, { enabled: 'false' }, { enable: true }]) {
    const box = open(null);
    writeFileSync(
      join(box.repo, '.tituskirch-skills.json'),
      JSON.stringify({ work: { triage } })
    );
    snapshot(box);
    assert.equal(
      resolve(box, {}, box.resolver, ['--check', 'work']).status,
      14
    );
  }
});

test('unsupported integration choices hold affected work without changing explicit boolean decisions', () => {
  const box = open(null);
  writeFileSync(
    join(box.repo, '.tituskirch-skills.json'),
    JSON.stringify({
      grillWith: false,
      grilling: true,
      work: {
        diagnoseWith: 'unsupported',
        resolveConflictsWith: false,
        resolveConflicts: false,
        diagnosingBugs: 'invalid'
      }
    })
  );
  snapshot(box);
  assert.deepEqual(detect(box).holds, {
    work: [
      'work.diagnosingBugs',
      'work.resolveConflictsWith',
      'work.diagnoseWith'
    ],
    refine: ['grillWith']
  });
  assert.equal(resolve(box, {}, box.resolver, ['--check', 'work']).status, 14);
  assert.deepEqual(
    parse(resolve(box, {}, box.resolver, ['--committed-only']).stdout),
    { grilling: true, work: { resolveConflicts: false } }
  );
});
