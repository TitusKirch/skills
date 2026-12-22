// What resolve-config.sh promises, checked against a real repo and a real copy of
// the script. Every case here was a bug at some point or is a rule a skill relies
// on; none of them is theoretical.

import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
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
  writeFileSync(
    join(box.repo, '.tituskirch-skills.json'),
    JSON.stringify({
      pr: { base: 'dev' },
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
  const forge_target = 'code.example.test:8443/group/tools/kit';
  const env = {
    PATH: `${bin}:${process.env.PATH}`,
    GITLAB_HOST: 'other.example.test',
    HOME: box.repo,
    TMPDIR: tmpdir(),
    forge_target
  };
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
  assert.equal(
    printed(
      'repo/review-external-pr',
      (skill) => `
resolved=$(sh "$skill/templates/resolve-config.sh" | jq 'del(.pr.base)') || exit 1
${snippet(skill, 'review-target')}
printf '%s\\n' "$loop_base"`
    ),
    'main'
  );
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
  const fixture = (profile = '') => {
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
          PATH: `${bin}:${process.env.PATH}`,
          TITUSKIRCH_SKILLS_PROFILE: profile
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

  test('legacy defaults and profiles are diagnosed without selecting a host or tracker', () => {
    const { box, git, run } = fixture();
    git('remote', 'add', 'origin', 'https://github.com/octo/base.git');
    const file = join(box.repo, '.tituskirch-skills.yaml');
    writeFileSync(
      file,
      'forge: github\nforgeHost: null\nissue:\n  tracker: linear\nprofiles:\n  ci:\n    forgeHost: another.example.test\n'
    );
    assert.deepEqual(parse(run().stdout), { issue: { tracker: 'linear' } });
    const resolved = run('--forge', '--remote', 'origin');
    assert.equal(resolved.status, 0, resolved.stderr);
    assert.match(resolved.stderr, /forge matches; removable/);
    assert.match(resolved.stderr, /forgeHost previously unset/);
    assert.match(resolved.stderr, /profiles.ci.forgeHost conflicts/);
    assert.equal(
      run('--forge', '--remote', 'origin', '--expect', resolved.stdout).status,
      0
    );
    writeFileSync(file, 'forgeHost: another.example.test\n');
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
    assert.equal(run().status, 13);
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
            check(run, 'forgeHost', matches);
          }
        );
      }
      await t.test(
        `SSH origin with ${scheme} web evidence and an active profile`,
        () => {
          const { box, git, run } = fixture('ci');
          stubProject(
            box,
            'github.com',
            `${scheme}://github.com/${repository}`
          );
          git('remote', 'add', 'origin', ssh);
          const file = join(box.repo, '.tituskirch-skills.json');
          for (const [legacy, matches] of [
            [`GITHUB.COM${defaultPort}`, true],
            ['github.com:22', false]
          ] as const) {
            writeFileSync(
              file,
              JSON.stringify({ profiles: { ci: { forgeHost: legacy } } })
            );
            check(run, 'profiles.ci.forgeHost', matches);
          }
        }
      );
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

test('legacy integration controls keep their meaning across profiles', () => {
  const box = open(null);
  writeFileSync(
    join(box.repo, '.tituskirch-skills.json'),
    JSON.stringify({
      grillWith: null,
      work: { diagnoseWith: 'diagnosing-bugs', resolveConflictsWith: false },
      profiles: {
        interactive: {
          grillWith: 'grilling',
          work: {
            diagnoseWith: false,
            resolveConflictsWith: 'resolving-merge-conflicts'
          }
        }
      }
    })
  );
  const base = resolve(box);
  assert.equal(base.status, 0, base.stderr);
  assert.deepEqual(parse(base.stdout), {
    grillWith: null,
    grilling: false,
    work: {
      diagnoseWith: 'diagnosing-bugs',
      diagnosingBugs: true,
      resolveConflictsWith: false,
      resolveConflicts: false
    }
  });
  assert.match(
    base.stderr,
    /work\.resolveConflictsWith.*work\.resolveConflicts.*false/
  );
  const profile = resolve(box, { TITUSKIRCH_SKILLS_PROFILE: 'interactive' });
  assert.equal(profile.status, 0, profile.stderr);
  assert.deepEqual(parse(profile.stdout), {
    grillWith: 'grilling',
    grilling: true,
    work: {
      diagnoseWith: false,
      diagnosingBugs: false,
      resolveConflictsWith: 'resolving-merge-conflicts',
      resolveConflicts: true
    }
  });
});

test('a standalone resolver applies the same profile to JSON or YAML', () => {
  const json = open(null);
  const yaml = open(null);
  writeFileSync(
    join(json.repo, '.tituskirch-skills.json'),
    JSON.stringify({
      work: false,
      profiles: {
        local: { verifyRefs: ['origin/main', 'origin/dev'], pr: null }
      }
    })
  );
  writeFileSync(
    join(yaml.repo, '.tituskirch-skills.yaml'),
    '# shared settings\nwork: false\nprofiles:\n  local:\n    verifyRefs: [origin/main, origin/dev]\n    pr: null\n'
  );
  const env = { TITUSKIRCH_SKILLS_PROFILE: 'local' };
  for (const args of [
    [],
    ['--explain'],
    ['--with-provenance'],
    ['--attended'],
    ['--get', 'work', '--default', 'true'],
    ['--get', 'pr', '--default', 'fallback'],
    ['--get', 'verifyRefs']
  ]) {
    const expected = resolve(json, env, json.resolver, args);
    assert.equal(expected.status, 0, expected.stderr);
    assert.deepEqual(resolve(yaml, env, yaml.resolver, args), expected);
  }
});

test('a modern profile override produces the same refusal for older consumers', () => {
  const box = open(null);
  writeFileSync(
    join(box.repo, '.tituskirch-skills.yaml'),
    'work:\n  resolveConflictsWith: resolving-merge-conflicts\nprofiles:\n  ci:\n    work:\n      resolveConflicts: false\n'
  );
  for (const key of ['work.resolveConflicts', 'work.resolveConflictsWith']) {
    const result = resolve(
      box,
      { TITUSKIRCH_SKILLS_PROFILE: 'ci' },
      box.resolver,
      ['--get', key]
    );
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, 'false\n');
  }
});

test('custom integration settings stop resolution even in inactive global profiles', () => {
  const box = open(null);
  const global = join(box.xdg, 'tituskirch-skills');
  mkdirSync(global, { recursive: true });
  const file = join(global, 'config.json');
  for (const config of [
    { grillWith: 'custom-provider' },
    { profiles: { inactive: { work: { diagnoseWith: 'custom-provider' } } } }
  ]) {
    writeFileSync(file, JSON.stringify(config));
    const result = resolve(box);
    assert.equal(result.status, 14, result.stderr);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /choose .*: true .* or false/);
    assert.doesNotMatch(result.stderr, /custom-provider/);
  }
  writeFileSync(
    file,
    '{"profiles":{"inactive":{"work":{"resolveConflictsWith":null,"resolveConflicts":true}}}}'
  );
  const conflict = resolve(box);
  assert.equal(conflict.status, 14, conflict.stderr);
  assert.equal(conflict.stdout, '');
  assert.match(
    conflict.stderr,
    /profiles\.inactive\.work\.resolveConflictsWith conflicts with profiles\.inactive\.work\.resolveConflicts/
  );
});

test('existing jq JSON input retains its scalar behavior before formatting', () => {
  const box = open(null);
  const json = '{"value":NaN}';
  writeFileSync(join(box.repo, '.tituskirch-skills.json'), json);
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

test('committed docs presets still resolve in the base and a selected profile', () => {
  const box = open(null, 'docs/write-docs');
  writeFileSync(
    join(box.repo, '.tituskirch-skills.yaml'),
    'docs:\n  preset: cli\n  render: duxt\nprofiles:\n  api:\n    docs:\n      preset: service\n'
  );
  execFileSync('git', ['add', '.tituskirch-skills.yaml'], { cwd: box.repo });
  execFileSync(
    'git',
    [
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.invalid',
      'commit',
      '-qm',
      'Commit legacy docs presets'
    ],
    { cwd: box.repo }
  );

  const args = ['--committed-only', '--revision', 'HEAD', '--get', 'docs'];
  const base = resolve(box, {}, box.resolver, args);
  assert.equal(base.status, 0, base.stderr);
  assert.deepEqual(parse(base.stdout), { preset: 'cli', render: 'duxt' });

  const profile = resolve(
    box,
    { TITUSKIRCH_SKILLS_PROFILE: 'api' },
    box.resolver,
    args
  );
  assert.equal(profile.status, 0, profile.stderr);
  assert.deepEqual(parse(profile.stdout), {
    preset: 'service',
    render: 'duxt'
  });
});

test('retired docs settings remain readable and setup lists their raw paths', () => {
  const box = open(null, 'docs/write-docs');
  const path = join(box.repo, '.tituskirch-skills.yaml');
  const original = [
    '# Documentation settings',
    'docs:',
    '  # Keep the published URL',
    '  url: https://docs.example.com/guide/',
    '  render: duxt',
    'profiles:',
    '  external:',
    '    docs:',
    '      render: null',
    '  disabled:',
    '    docs: false',
    ''
  ].join('\n');
  writeFileSync(path, original);

  const expected = { url: 'https://docs.example.com/guide/' };
  const enabled = (profile?: string) => {
    const out = resolve(
      box,
      profile ? { TITUSKIRCH_SKILLS_PROFILE: profile } : {},
      box.resolver,
      ['--get', 'docs']
    );
    assert.equal(out.status, 0, out.stderr);
    return JSON.parse(out.stdout) as unknown;
  };
  assert.deepEqual(enabled(), { ...expected, render: 'duxt' });
  assert.deepEqual(enabled('external'), { ...expected, render: null });
  assert.equal(enabled('disabled'), false);

  const setup = readFileSync(
    join(ROOT, 'skills/meta/tituskirch-skills-setup/REFERENCE.md'),
    'utf8'
  );
  const filter = /### Retired docs settings[\s\S]*?```jq\n([\s\S]*?)```/.exec(
    setup
  )?.[1];
  assert.ok(filter, 'setup publishes a read-only inventory recipe');
  const inventory = () => {
    const document = resolve(box, {}, box.resolver, ['--document', path]);
    assert.equal(document.status, 0, document.stderr);
    return execFileSync('jq', ['-c', filter], {
      input: document.stdout,
      encoding: 'utf8'
    });
  };
  assert.equal(
    inventory(),
    '["docs","render"]\n["profiles","external","docs","render"]\n'
  );
  assert.equal(readFileSync(path, 'utf8'), original);

  // The fixture applies only the separately approved line removals.
  const approved = original
    .replace('  render: duxt\n', '')
    .replace('      render: null\n', '')
    .replace('    docs:\n  disabled:', '    docs: {}\n  disabled:');
  writeFileSync(path, approved);
  assert.deepEqual(enabled(), expected);
  assert.deepEqual(enabled('external'), expected);
  assert.equal(enabled('disabled'), false);
  assert.equal(inventory(), '');
  assert.equal(readFileSync(path, 'utf8'), approved);
});

test('a revision without committed config still resolves clone-local verification refs', () => {
  const box = open(null);
  execFileSync(
    'git',
    [
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.invalid',
      'commit',
      '--allow-empty',
      '-qm',
      'No committed config'
    ],
    { cwd: box.repo }
  );
  writeFileSync(
    join(box.repo, '.tituskirch-skills.yaml'),
    'verify: echo uncommitted\nmergeDeps:\n  verify: echo uncommitted legacy\n'
  );
  writeFileSync(
    join(box.repo, '.tituskirch-skills.local.json'),
    '{"verifyRefs":["origin/main"]}'
  );

  const result = resolve(box, {}, box.resolver, [
    '--revision',
    'HEAD',
    '--with-provenance'
  ]);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(parse(result.stdout), {
    profile: null,
    selectedBy: null,
    keys: [{ path: ['verifyRefs'], layer: 'local', profile: null }],
    config: { verifyRefs: ['origin/main'] }
  });
  const document = resolve(box, {}, box.resolver, [
    '--document',
    '--revision',
    'HEAD'
  ]);
  assert.equal(document.status, 0, document.stderr);
  assert.equal(document.stdout, '');
  const approval = resolve(box, {}, box.resolver, [
    '--committed-only',
    '--with-provenance',
    '--revision',
    'HEAD'
  ]);
  assert.equal(approval.status, 0, approval.stderr);
  assert.equal(approval.stdout, '');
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
  const expected = {
    profile: null,
    selectedBy: null,
    keys: [{ path: ['work'], layer: 'repo', profile: null }],
    config: { work: false }
  };
  for (const rev of [json, 'HEAD']) {
    const result = read(rev);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(parse(result.stdout), expected);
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
...`
  );
  const out = resolve(box, {}, box.resolver, [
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
    newline: 'one\ntwo'
  });
});

test('colons in comments after YAML list scalars are ignored', () => {
  const box = open(null);
  writeFileSync(
    join(box.repo, '.tituskirch-skills.yml'),
    'verifyRefs:\n  - origin/dev # note: integration branch\n  - origin/main\t# note:\n'
  );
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
    for (const args of probes) {
      const out = resolve(box, {}, box.resolver, args);
      assert.equal(out.status, 12, out.stderr || source);
      assert.equal(out.stdout, '');
      assert.ok(out.stderr.includes(`repo config ${file}:`));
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

test('mixed layers preserve whole agents, profile provenance and private limits', () => {
  const box = open(null);
  const global = join(box.xdg, 'tituskirch-skills');
  mkdirSync(global, { recursive: true });
  writeFileSync(
    join(global, 'config.yaml'),
    'attended: true\nagents:\n  implement-issue:\n    hard: global-worker\n'
  );
  writeFileSync(
    join(box.repo, '.tituskirch-skills.json'),
    '{"work":false,"profiles":{"laptop":{"pr":null}}}'
  );
  const local = join(box.repo, '.tituskirch-skills.local.yml');
  writeFileSync(
    local,
    'defaultProfile: laptop\nagents:\n  implement-issue:\n    run: local-worker\nprofiles:\n  laptop:\n    attended: false\n    work:\n      concurrency: 2\n'
  );
  const mixed = resolve(box, {}, box.resolver, ['--with-provenance']);
  assert.equal(mixed.status, 0, mixed.stderr);
  assert.deepEqual(parse(mixed.stdout), {
    profile: 'laptop',
    selectedBy: 'local',
    keys: [
      { path: ['attended'], layer: 'local', profile: 'laptop' },
      {
        path: ['agents', 'implement-issue', 'run'],
        layer: 'local',
        profile: null
      },
      { path: ['work'], layer: 'repo', profile: null },
      { path: ['pr'], layer: 'repo', profile: 'laptop' }
    ],
    config: {
      attended: false,
      work: false,
      agents: { 'implement-issue': { run: 'local-worker' } },
      pr: null
    }
  });
  writeFileSync(local, 'work:\n  refine:\n    append: true\n');
  const refused = resolve(box);
  assert.equal(refused.status, 13);
  assert.equal(refused.stdout, '');
  assert.match(
    refused.stderr,
    /local config .*\.local\.yml may not set work\.refine\.append/
  );
  writeFileSync(local, 'attended: false\n');
  execFileSync('git', ['add', local], { cwd: box.repo });
  const tracked = resolve(box);
  assert.equal(tracked.status, 13);
  assert.match(tracked.stderr, /\.local\.yml is tracked by git/);
});

test('a same-layer conflict names all files before settings can be used', () => {
  const box = open(null);
  const global = join(box.xdg, 'tituskirch-skills');
  mkdirSync(global, { recursive: true });
  for (const ext of ['json', 'yaml', 'yml']) {
    writeFileSync(join(global, `config.${ext}`), '{}');
  }
  const args = ['--get', 'attended', '--default', 'true'];
  const result = resolve(box, {}, box.resolver, args);
  assert.equal(result.status, 12);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /conflicting global config files/);
  for (const ext of ['json', 'yaml', 'yml'])
    assert.ok(result.stderr.includes(join(global, `config.${ext}`)));
  rmSync(global, { recursive: true });
  writeFileSync(join(box.repo, '.tituskirch-skills.yml'), '{}');
  const noJq = resolve(box, { PATH: pathWithoutJq(box) }, box.resolver, args);
  assert.equal(noJq.status, 10);
  assert.equal(noJq.stdout, '');
  assert.match(noJq.stderr, /jq is not installed/);
});

describe('profile selection', () => {
  test('no profile selected leaves the base config alone', () => {
    const box = open('with-profiles.json');
    const out = parse(resolve(box).stdout);
    assert.equal((out.work as Record<string, unknown>).branch, 'branch:dev');
    assert.deepEqual(out.release, { promote: 'auto' });
  });

  test('TITUSKIRCH_SKILLS_PROFILE selects the overlay', () => {
    const box = open('with-profiles.json');
    const out = parse(resolve(box, { TITUSKIRCH_SKILLS_PROFILE: 'ci' }).stdout);
    assert.equal((out.work as Record<string, unknown>).branch, 'worktree');
    assert.equal(out.release, false, 'a profile can disable a skill');
  });

  test('CI=true selects the ci profile', () => {
    const box = open('with-profiles.json');
    const out = parse(resolve(box, { CI: 'true' }).stdout);
    assert.equal((out.work as Record<string, unknown>).branch, 'worktree');
  });

  test('CI=false does NOT select it — a non-empty value is not a truthy one', () => {
    const box = open('with-profiles.json');
    const out = parse(resolve(box, { CI: 'false' }).stdout);
    assert.equal((out.work as Record<string, unknown>).branch, 'branch:dev');
  });

  test('an explicit profile beats CI detection', () => {
    const box = open('with-profiles.json');
    const out = parse(
      resolve(box, { CI: 'true', TITUSKIRCH_SKILLS_PROFILE: 'audit' }).stdout
    );
    assert.equal((out.work as Record<string, unknown>).branch, 'branch:dev');
    assert.deepEqual(out.commit, { scopeVocab: ['only-this'] });
  });

  test('an explicitly named unknown profile fails with exit 11, and says so', () => {
    const box = open('with-profiles.json');
    const run = resolve(box, { TITUSKIRCH_SKILLS_PROFILE: 'typo' });
    assert.equal(run.status, 11);
    assert.equal(
      run.stdout,
      '',
      'no base config leaks out as if it were the overlay'
    );
    assert.match(run.stderr, /names no profile 'typo'/);
  });

  for (const args of [
    [],
    ['--explain'],
    ['--attended'],
    ['--get', 'work.branch', '--default', 'worktree']
  ])
    test(`no config file defines the named profile either (${args[0] ?? 'plain'})`, () => {
      const box = open(null);
      const run = resolve(
        box,
        { TITUSKIRCH_SKILLS_PROFILE: 'unattended' },
        box.resolver,
        args
      );
      assert.equal(run.status, 11, run.stderr);
      assert.equal(run.stdout, '');
      assert.match(run.stderr, /names no profile 'unattended'/);
      // Nothing was named: the empty variable and a detected ci stay without a config.
      const unnamed: Record<string, string>[] = [
        { TITUSKIRCH_SKILLS_PROFILE: '' },
        { CI: 'true' }
      ];
      for (const env of unnamed)
        assert.equal(resolve(box, env, box.resolver, args).status, 0);
    });

  test('a detected ci the config does not define degrades to the base, and says so', () => {
    const box = open('minimal.json');
    const run = resolve(box, { CI: 'true' });
    assert.equal(run.status, 0);
    assert.deepEqual(parse(run.stdout), { language: 'de' });
    assert.match(run.stderr, /no profile named 'ci'/);
  });
});

describe('merge semantics', () => {
  test('objects merge recursively — siblings survive', () => {
    const box = open('with-profiles.json');
    const out = parse(resolve(box, { TITUSKIRCH_SKILLS_PROFILE: 'ci' }).stdout);
    const work = out.work as Record<string, unknown>;
    const labels = work.labels as Record<string, unknown>;
    assert.equal(labels.approved, 'ci: queued', 'overlay wins');
    assert.equal(
      labels.awaitingReview,
      'ai: awaiting review',
      'untouched sibling survives'
    );
    assert.equal(labels.accepted, 'ai: accepted');
    assert.equal(work.cap, 10, 'untouched key in the same section survives');
  });

  test('arrays are replaced, never concatenated', () => {
    const box = open('with-profiles.json');
    const out = parse(
      resolve(box, { TITUSKIRCH_SKILLS_PROFILE: 'audit' }).stdout
    );
    assert.deepEqual((out.commit as Record<string, unknown>).scopeVocab, [
      'only-this'
    ]);
  });

  test('an explicit null sets null rather than deleting the key', () => {
    const box = open('with-profiles.json');
    const out = parse(
      resolve(box, { TITUSKIRCH_SKILLS_PROFILE: 'audit' }).stdout
    );
    assert.ok('verify' in out, 'the key is still present');
    assert.equal(out.verify, null);
  });

  test('profiles never appear in the resolved output', () => {
    const box = open('with-profiles.json');
    const envs: Record<string, string>[] = [
      {},
      { TITUSKIRCH_SKILLS_PROFILE: 'ci' }
    ];
    for (const env of envs) {
      assert.equal('profiles' in parse(resolve(box, env).stdout), false);
    }
  });

  test('a config without profiles resolves to itself', () => {
    const box = open('minimal.json');
    assert.deepEqual(parse(resolve(box).stdout), { language: 'de' });
  });
});

describe('exit codes — the difference between "nothing to do" and "broken"', () => {
  test('no config at all is exit 0 with no output, not an error', () => {
    const box = open(null);
    const run = resolve(box);
    assert.equal(run.status, 0);
    assert.equal(run.stdout.trim(), '');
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

  for (const layer of ['global', 'local'])
    test(`a ${layer} file alone needs jq too`, () => {
      const box = open(null);
      const dir = join(box.xdg, 'tituskirch-skills');
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        layer === 'global'
          ? join(dir, 'config.json')
          : join(box.repo, '.tituskirch-skills.local.json'),
        '{"attended":false}'
      );
      assert.equal(resolve(box, { PATH: pathWithoutJq(box) }).status, 10);
    });

  // jq.exe ends its lines in CRLF unless it is told -b, which jq 1.6 on Linux does not know.
  for (const binary of [true, false])
    test(`a jq that writes CRLF ${binary ? 'resolves a private config like any other' : 'and has no -b is called without it'}`, () => {
      const box = open(null);
      writeFileSync(
        join(box.repo, '.tituskirch-skills.json'),
        '{"work":{"branch":"branch:dev"}}'
      );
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
      if (binary) assert.equal(get('work.concurrency').stdout, '2\n');
      const branch = get('work.branch');
      assert.equal(branch.status, 0, branch.stderr);
      assert.equal(branch.stdout.trim(), 'branch:dev');
    });

  test('no config at all needs no jq', () => {
    const box = open(null);
    const run = resolve(box, { PATH: pathWithoutJq(box) });
    assert.deepEqual(run, { status: 0, stdout: '', stderr: '' });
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
    [13, '{}', () => ({})],
    [14, '{"work":{"labels":{"done":"x"}}}', () => ({})]
  ];
  for (const [status, config, env] of stops)
    test(`exit ${status} says what it means and that the run stops`, () => {
      const box = open(null);
      writeFileSync(join(box.repo, '.tituskirch-skills.json'), config);
      if (status === 13)
        writeFileSync(
          join(box.repo, '.tituskirch-skills.local.json'),
          '{"verify":"true"}'
        );
      const run = resolve(box, env(box));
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
      const run = resolve(box);
      assert.equal(run.status, 12, run.stderr);
      assert.equal(run.stdout, '');
      assert.match(run.stderr, /is not one JSON object/);
    });

  test('one object still resolves, whatever whitespace surrounds it', () => {
    const box = open(null);
    writeFileSync(
      join(box.repo, '.tituskirch-skills.json'),
      '\n\n  {"verify":"pnpm verify"}\n\n'
    );
    const run = resolve(box);
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(JSON.parse(run.stdout), { verify: 'pnpm verify' });
  });
});

// The lifecycle keys were renamed with no release accepting both. A config still using
// an old key would otherwise resolve cleanly, and every skill would read the new key as
// absent and fall back to a default string the tracker may not have.
describe('a renamed work.labels key', () => {
  const renamed: [old: string, now: string][] = [
    ['ready', 'approved'],
    ['working', 'implementing'],
    ['reviewRequested', 'awaitingReview'],
    ['needsHuman', 'escalated'],
    ['done', 'accepted']
  ];
  for (const [old, now] of renamed)
    test(`work.labels.${old} is exit 14, naming work.labels.${now}`, () => {
      const box = open(null);
      writeFileSync(
        join(box.repo, '.tituskirch-skills.json'),
        JSON.stringify({ work: { labels: { [old]: 'ai: x' } } })
      );
      const run = resolve(box);
      assert.equal(run.status, 14, run.stderr);
      assert.equal(run.stdout, '');
      assert.match(
        run.stderr,
        new RegExp(`work\\.labels\\.${old} .*work\\.labels\\.${now}\\b`)
      );
    });

  test('an old key inside a profile fails too, whether selected or not', () => {
    const box = open(null);
    writeFileSync(
      join(box.repo, '.tituskirch-skills.json'),
      JSON.stringify({
        work: { labels: { approved: 'ai: approved' } },
        profiles: { ci: { work: { labels: { done: 'ci: done' } } } }
      })
    );
    const run = resolve(box);
    assert.equal(run.status, 14, run.stderr);
    assert.match(
      run.stderr,
      /profiles\.ci\.work\.labels\.done .*profiles\.ci\.work\.labels\.accepted\b/
    );
  });

  test('the new keys, and work: false, resolve as before', () => {
    const box = open(null);
    const labels = Object.fromEntries(renamed.map(([, now]) => [now, now]));
    writeFileSync(
      join(box.repo, '.tituskirch-skills.json'),
      JSON.stringify({ work: { labels }, profiles: { off: { work: false } } })
    );
    const run = resolve(box);
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(parse(run.stdout), { work: { labels } });
  });
});

// The skills renamed with no release accepting both names. A config keying a worker or a
// schedule entry by an old name would otherwise resolve cleanly, and the skill reading the
// new key would run as if the entry were absent.
describe('a skill keyed under its old name', () => {
  const keyed: [at: string[], old: string, now: string][] = [
    [['agents'], 'work-implement', 'implement-issue'],
    [['agents'], 'work-review', 'review-issue']
  ];
  const nest = (at: string[], leaf: unknown): unknown =>
    at.reduceRight<unknown>((v, k) => ({ [k]: v }), leaf);
  for (const [at, old, now] of keyed)
    test(`${at.join('.')}.${old} is exit 14, an unknown skill naming ${now}`, () => {
      const box = open(null);
      writeFileSync(
        join(box.repo, '.tituskirch-skills.json'),
        JSON.stringify(nest(at, { [old]: { days: 7 } }))
      );
      const run = resolve(box);
      assert.equal(run.status, 14, run.stderr);
      assert.equal(run.stdout, '');
      assert.match(
        run.stderr,
        new RegExp(`${at.join('\\.')}\\.${old} .*unknown skill.*\\b${now}\\b`)
      );
    });

  test('an old name inside a profile fails too, whether selected or not', () => {
    const box = open(null);
    writeFileSync(
      join(box.repo, '.tituskirch-skills.json'),
      JSON.stringify({
        profiles: { ci: { agents: { 'work-review': { run: 'x' } } } }
      })
    );
    const run = resolve(box);
    assert.equal(run.status, 14, run.stderr);
    assert.match(
      run.stderr,
      /profiles\.ci\.agents\.work-review .*unknown skill.*\breview-issue\b/
    );
  });

  for (const old of [
    'tituskirch-skills-config',
    'configure-tituskirch-skills'
  ]) {
    const newName = 'tituskirch-skills-setup';
    for (const [layer, at] of [
      ['repo', ['agents']],
      ['repo', ['maintainRepo', 'schedule']],
      ['global', ['agents']],
      ['local', ['agents']]
    ] as const) {
      for (const profile of [[], ['profiles', 'ci']]) {
        const path = [...profile, ...at];
        test(`${layer} ${[...path, old].join('.')} names ${newName} directly`, () => {
          const box = open(null);
          const global = join(box.xdg, 'tituskirch-skills');
          mkdirSync(global, { recursive: true });
          const file = {
            repo: join(box.repo, '.tituskirch-skills.json'),
            global: join(global, 'config.json'),
            local: join(box.repo, '.tituskirch-skills.local.json')
          }[layer];
          const entry =
            at[0] === 'agents' ? { run: 'private-value' } : { days: 7 };
          writeFileSync(file, JSON.stringify(nest(path, { [old]: entry })));
          const run = resolve(box);
          assert.equal(run.status, 14, run.stderr);
          assert.equal(run.stdout, '');
          assert.ok(
            run.stderr.includes(`${file}: ${[...path, old].join('.')}`)
          );
          assert.match(
            run.stderr,
            /unknown skill .* was renamed to tituskirch-skills-setup\b/
          );
          assert.doesNotMatch(run.stderr, /private-value/);
        });
      }
    }

    test(`a private YAML profile names the replacement for ${old} without leaking values`, () => {
      const box = open(null);
      const file = join(box.repo, '.tituskirch-skills.local.yaml');
      writeFileSync(
        file,
        `profiles:\n  later:\n    agents:\n      ${old}:\n        run: private-value\n`
      );
      const run = resolve(box);
      assert.equal(run.status, 14, run.stderr);
      assert.equal(run.stdout, '');
      assert.ok(run.stderr.includes(`${file}: profiles.later.agents.${old}`));
      assert.match(run.stderr, /was renamed to tituskirch-skills-setup\b/);
      assert.doesNotMatch(run.stderr, /private-value/);
    });
  }

  test('the new names, and maintainRepo: false, resolve as before', () => {
    const box = open(null);
    const config = {
      agents: { 'implement-issue': { run: 'x' }, 'review-issue': { run: 'y' } },
      maintainRepo: {
        schedule: { 'tituskirch-skills-setup': { days: 7 } }
      },
      profiles: { off: { maintainRepo: false } }
    };
    writeFileSync(
      join(box.repo, '.tituskirch-skills.json'),
      JSON.stringify(config)
    );
    const run = resolve(box);
    assert.equal(run.status, 0, run.stderr);
    const { profiles: _, ...base } = config;
    assert.deepEqual(parse(run.stdout), base);
  });
});

// One key, read by the script: a skill names the key and its documented default, and never
// has to know how jq spells a missing value.
describe('--get reads one key', () => {
  const config = {
    work: { branch: 'branch:dev', cap: 0, parallel: false, feedback: null },
    commit: { scopeVocab: ['api', 'web app'], scopes: [] },
    agents: { 'review-issue': { run: 'codex:x@high' } },
    release: false
  };
  const box = open(null);
  writeFileSync(
    join(box.repo, '.tituskirch-skills.json'),
    JSON.stringify(config)
  );
  const get = (key: string, ...rest: string[]) => {
    const run = resolve(box, {}, box.resolver, ['--get', key, ...rest]);
    assert.equal(run.status, 0, run.stderr);
    return run.stdout;
  };

  test('a set value wins over the default, whatever its type', () => {
    assert.equal(get('work.branch', '--default', 'worktree'), 'branch:dev\n');
    assert.equal(get('work.cap', '--default', '5'), '0\n');
    assert.equal(
      get('agents.review-issue'),
      '{"run":"codex:x@high"}\n',
      'an object is one line of JSON'
    );
  });

  test('false is an answer, and only an absent or null key takes the default', () => {
    assert.equal(get('work.parallel', '--default', 'true'), 'false\n');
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

  test('it reads the resolved config, profile and --repo included', () => {
    const profiled = open('with-profiles.json');
    const read = (env: Record<string, string>, args: string[] = []) =>
      resolve(profiled, env, profiled.resolver, [
        '--get',
        'work.branch',
        ...args
      ]).stdout;
    assert.equal(read({}), 'branch:dev\n');
    assert.equal(read({ CI: 'true' }), 'worktree\n');
    assert.equal(read({ CI: 'true' }, ['--repo', profiled.repo]), 'worktree\n');
  });

  test('without a config file the default is the answer, with or without jq', () => {
    const bare = open(null);
    const envs: Record<string, string>[] = [{}, { PATH: pathWithoutJq(bare) }];
    for (const env of envs) {
      const run = resolve(bare, env, bare.resolver, [
        '--get',
        'work.branch',
        '--default',
        'worktree'
      ]);
      assert.equal(run.status, 0, run.stderr);
      assert.equal(run.stdout, 'worktree\n');
    }
  });

  test('a config that does not resolve prints no default', () => {
    const broken = open(null);
    writeFileSync(join(broken.repo, '.tituskirch-skills.json'), '[]');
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
      'meta/tituskirch-skills-setup'
    ];
    const results = paths.map(
      (p) => resolve(open('with-profiles.json', p), { CI: 'true' }).stdout
    );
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
    assert.equal(
      follow(box).stdout,
      '{"work":{"branch":"branch:dev"},"attended":false}branch:devtrue\n'
    );
    assert.equal(
      follow(box, {}, 'work.cap').stdout,
      '{"work":{"branch":"branch:dev"},"attended":false}thedefaulttrue\n'
    );
  });

  test('takes the defaults where the repo has no config', () => {
    assert.equal(follow(open(null)).stdout, '{}thedefaulttrue\n');
  });

  test('ends with the resolver’s status and message where it stops', () => {
    const box = open('with-profiles.json');
    const run = follow(box, { TITUSKIRCH_SKILLS_PROFILE: 'typo' });
    assert.equal(run.status, 11);
    assert.equal(run.stdout, '');
    assert.match(run.stderr, /names no profile 'typo'/);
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
    local?: string
  ) => {
    const box = open(null);
    if (config !== undefined)
      writeFileSync(join(box.repo, '.tituskirch-skills.json'), config);
    if (local !== undefined)
      writeFileSync(join(box.repo, '.tituskirch-skills.local.json'), local);
    writeFileSync(
      join(box.skill, 'templates', 'verify-run.sh'),
      'echo ran\nwhile [ $# -gt 0 ]; do [ "$1" != --ref ] || echo "$2"; shift; done\n'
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
    assert.equal(refs(undefined, false), 'ran\n', 'no config file, no jq');
  });

  test('a Node version nobody filled in stops before the runner', () => {
    const run = gate(undefined, true, '');
    assert.notEqual(run.status, 0);
    assert.equal(run.stdout, '');
  });

  test('the gate uses repo-local refs, including an explicit empty override', () => {
    const config = '{"verifyRefs":["origin/main"]}';
    const run = gate(config, true, 'v22.14.0', '{"verifyRefs":["origin/dev"]}');
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stdout, 'ran\norigin/dev\nrepo-local\n');

    const cleared = gate(config, true, 'v22.14.0', '{"verifyRefs":[]}');
    assert.equal(cleared.status, 0, cleared.stderr);
    assert.equal(cleared.stdout, 'ran\nrepo-local\n');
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

  test('no config at all is attended, with or without jq', () => {
    assert.equal(answer(undefined), 'true\n');
    assert.equal(
      answer(undefined, (box) => ({ PATH: pathWithoutJq(box) })),
      'true\n'
    );
  });

  test('a profile cannot switch attendance', () => {
    const config = { profiles: { unattended: { attended: false } } };
    assert.equal(
      answer(config, () => ({ TITUSKIRCH_SKILLS_PROFILE: 'unattended' })),
      'true\n'
    );
    assert.equal(answer(config), 'true\n');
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

// The global layer supplies defaults. The repo-local layer is restricted to
// designated keys, and committed reads provide independent approval evidence.
describe('private layers', () => {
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
  const work = (out: Record<string, unknown>) =>
    out.work as Record<string, unknown>;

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
    const without = commit({ profiles: { audit: {} } });
    const withBot = commit({ profiles: { audit: { trustedBots: bots } } });
    const review = (governing: string) =>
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
            TITUSKIRCH_SKILLS_PROFILE: 'audit',
            ...checkoutRuntime(skill),
            skill,
            governing,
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
  });

  test('global project defaults yield to committed values across profiles', () => {
    const box = open(null);
    writeGlobal(box, {
      pr: { base: 'global' },
      verify: 'global-check',
      futureKey: true,
      profiles: {
        audit: {
          work: { cap: 3 },
          pr: false,
          verify: 'audit',
          verifyRefs: ['origin/main']
        }
      }
    });
    writeFileSync(
      join(box.repo, '.tituskirch-skills.json'),
      '{"work":false,"pr":{"base":"dev"},"profiles":{"audit":{"pr":{"language":"de"},"verifyRefs":null}}}'
    );
    const run = resolve(
      box,
      { TITUSKIRCH_SKILLS_PROFILE: 'audit' },
      box.resolver,
      ['--with-provenance']
    );
    assert.equal(run.status, 0, run.stderr);
    const { config, keys } = parse(run.stdout);
    assert.deepEqual(config, {
      pr: { base: 'dev', language: 'de' },
      verify: 'audit',
      futureKey: true,
      work: false,
      verifyRefs: null
    });
    assert.ok(Array.isArray(keys));
    assert.deepEqual(
      keys.find((key) => key.path[0] === 'verify'),
      {
        path: ['verify'],
        layer: 'global',
        profile: 'audit'
      }
    );
    const repoOnly = resolve(
      box,
      { TITUSKIRCH_SKILLS_PROFILE: 'audit' },
      box.resolver,
      ['--committed-only']
    );
    assert.equal(repoOnly.status, 0, repoOnly.stderr);
    assert.deepEqual(parse(repoOnly.stdout), {
      pr: { base: 'dev', language: 'de' },
      work: false,
      verifyRefs: null
    });
  });

  test('later layers win: global, then repo, then repo-local', () => {
    const box = open('minimal.json');
    writeGlobal(box, { work: { concurrency: 2 }, attended: false });
    assert.equal(work(parse(resolve(box).stdout)).concurrency, 2);

    writeFileSync(
      join(box.repo, '.tituskirch-skills.json'),
      JSON.stringify({ language: 'de', work: { concurrency: 3, cap: 4 } })
    );
    let out = parse(resolve(box).stdout);
    assert.equal(work(out).concurrency, 3, 'the repo beats the global file');
    assert.equal(out.attended, false, 'an untouched global key survives');

    writeLocal(box, { work: { concurrency: 5 } });
    out = parse(resolve(box).stdout);
    assert.equal(work(out).concurrency, 5, 'the repo-local file beats both');
    assert.equal(work(out).cap, 4, 'a committed sibling survives');
    assert.equal(out.language, 'de');
  });

  test('a global file alone resolves, without any committed config', () => {
    const box = open(null);
    writeGlobal(box, { attended: false });
    const run = resolve(box);
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(parse(run.stdout), { attended: false });
  });

  test('a clone can supply the refs its verification gate needs', () => {
    const box = open(null);
    writeLocal(box, { verifyRefs: ['origin/main'] });
    const run = resolve(box);
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(parse(run.stdout), { verifyRefs: ['origin/main'] });
  });

  test('the effective refs and their provenance come from the same resolution', () => {
    const box = open(null);
    writeFileSync(
      join(box.repo, '.tituskirch-skills.json'),
      JSON.stringify({ verifyRefs: ['origin/main'] })
    );
    writeLocal(box, {
      profiles: {
        audit: { verifyRefs: ['origin/dev'] },
        empty: { verifyRefs: [] },
        clear: { verifyRefs: null }
      }
    });

    for (const [profile, refs, layer] of [
      ['', ['origin/main'], 'repo'],
      ['audit', ['origin/dev'], 'local'],
      ['empty', [], 'local'],
      ['clear', null, 'local']
    ] as const) {
      const run = resolve(
        box,
        { TITUSKIRCH_SKILLS_PROFILE: profile },
        box.resolver,
        ['--with-provenance']
      );
      assert.equal(run.status, 0, run.stderr);
      assert.deepEqual(parse(run.stdout), {
        config: { verifyRefs: refs },
        profile: profile || null,
        selectedBy: profile ? 'env' : null,
        keys: [{ path: ['verifyRefs'], layer, profile: profile || null }]
      });
    }
  });

  test('a malformed repo-local verifyRefs list is a config error, even in an unused profile', () => {
    const box = open(null);
    for (const value of [
      'origin/main',
      [''],
      ['-x'],
      ['origin/main', 'origin/main'],
      [null],
      ['main\n'],
      ['HEAD~1']
    ]) {
      writeLocal(box, { profiles: { unused: { verifyRefs: value } } });
      const run = resolve(box);
      assert.equal(run.status, 12, run.stderr);
      assert.equal(run.stdout, '');
      assert.match(run.stderr, /profiles\.unused\.verifyRefs/);
    }
  });

  const undesignated: [config: unknown, path: string][] = [
    [{ verify: 'true' }, 'verify'],
    [{ trustedBots: [] }, 'trustedBots'],
    [{ trust: {} }, 'trust'],
    [{ verifyTiers: [] }, 'verifyTiers'],
    [{ mergeDeps: { merge: 'all' } }, 'mergeDeps.merge'],
    [{ work: {} }, 'work'],
    [{ notAKey: 1 }, 'notAKey'],
    [{ profiles: { ci: { verify: 'true' } } }, 'profiles.ci.verify'],
    [{ work: { concurrency: { extra: 1 } } }, 'work.concurrency.extra'],
    [{ agents: 'claude:opus@high' }, 'agents'],
    [{ agents: [{ run: 'x' }] }, 'agents.0.run'],
    [
      { profiles: { ci: { work: { concurrency: { extra: 1 } } } } },
      'profiles.ci.work.concurrency.extra'
    ],
    [{ work: { concurrency: [{ extra: 1 }] } }, 'work.concurrency.0.extra'],
    [
      { profiles: { ci: { work: { concurrency: [{ extra: 1 }] } } } },
      'profiles.ci.work.concurrency.0.extra'
    ],
    [{ profiles: [{}] }, 'profiles.0'],
    [{ $schema: { extra: 1 } }, '$schema.extra'],
    [{ profiles: { ci: { $schema: 'x' } } }, 'profiles.ci.$schema']
  ];
  for (const [config, path] of undesignated)
    test(`a repo-local file setting ${path} is rejected with its path and layer`, () => {
      const box = open('with-profiles.json');
      writeLocal(box, config);
      const run = resolve(box);
      assert.equal(run.status, 13, run.stderr);
      assert.equal(run.stdout, '', 'nothing resolves past a rejected layer');
      assert.ok(
        run.stderr.includes('local config'),
        `names the layer: ${run.stderr}`
      );
      assert.ok(run.stderr.includes(path), `names the path: ${run.stderr}`);
    });

  test('global profile fragments must be mappings without profile metadata', () => {
    const box = open(null);
    for (const profiles of [
      [{}],
      { ci: false },
      { ci: { defaultProfile: 'x' } }
    ]) {
      writeGlobal(box, { profiles });
      const run = resolve(box);
      assert.equal(run.status, 12, run.stderr);
      assert.match(run.stderr, /global profiles must be mappings/);
    }
  });

  describe('the launcher and the agents of a private layer', () => {
    const pair = ['claude:a@high', 'codex:b@high'];
    const commit = (box: ReturnType<typeof open>, config: unknown) =>
      writeFileSync(
        join(box.repo, '.tituskirch-skills.json'),
        JSON.stringify(config)
      );

    test('a skill inherits its whole role with provenance unless it has its own entry', () => {
      const box = open(null);
      writeGlobal(box, {
        agents: {
          roles: { routine: { run: 'claude:global' } },
          'compact-readme': { run: 'codex:exception' }
        }
      });
      commit(box, { agents: { roles: { routine: { run: 'claude:repo' } } } });
      writeLocal(box, {
        agents: { 'sync-manifest-links': false },
        profiles: {
          p: { agents: { roles: { routine: { run: 'codex:local' } } } }
        }
      });
      const result = resolve(
        box,
        { TITUSKIRCH_SKILLS_PROFILE: 'p' },
        box.resolver,
        ['--with-provenance']
      );
      assert.equal(result.status, 0, result.stderr);
      const { config, keys } = JSON.parse(result.stdout) as {
        config: { agents: Record<string, unknown> };
        keys: { path: string[] }[];
      };
      assert.deepEqual(config.agents['tituskirch-skills-setup'], {
        run: 'codex:local'
      });
      assert.deepEqual(config.agents['compact-readme'], {
        run: 'codex:exception'
      });
      assert.equal(config.agents['sync-manifest-links'], false);
      assert.deepEqual(
        keys.find((key) => key.path[1] === 'tituskirch-skills-setup'),
        {
          path: ['agents', 'tituskirch-skills-setup', 'run'],
          sourcePath: ['agents', 'roles', 'routine', 'run'],
          layer: 'local',
          profile: 'p'
        }
      );
    });

    test('role assignments match all twelve legacy assignments in each layer and profile', () => {
      const box = open(null);
      const pair = ['claude:first', 'claude:second@high'];
      const roles = {
        implement: { run: pair[0], hard: pair[1] },
        review: { run: 'codex:review' },
        refine: { consensus: pair, rounds: [1, 2] },
        routine: { run: 'claude:routine' },
        reasoning: { run: 'codex:reasoning@medium' },
        dependencies: { escalate: pair },
        design: { consensus: pair, rounds: 3 }
      };
      const legacy = {
        'implement-issue': roles.implement,
        'review-issue': roles.review,
        'refine-issue': roles.refine,
        'tituskirch-skills-setup': roles.routine,
        'compact-readme': roles.routine,
        'sync-manifest-links': roles.routine,
        'write-contributing': roles.routine,
        'write-agent-instructions': roles.reasoning,
        'write-docs': roles.reasoning,
        'merge-deps': roles.dependencies,
        'update-deps': roles.dependencies,
        'design-brand': roles.design
      };
      for (const [layer, write] of [
        ['global', writeGlobal],
        ['repo', commit],
        ['local', writeLocal]
      ] as const) {
        for (const profile of [null, 'p']) {
          for (const launcher of ['hc', 'builtin']) {
            const env: Record<string, string> = profile
              ? { TITUSKIRCH_SKILLS_PROFILE: profile }
              : {};
            const wrap = (agents: unknown) =>
              profile
                ? { profiles: { [profile]: { launcher, agents } } }
                : { launcher, agents };
            const read = () => {
              const result = resolve(box, env, box.resolver, [
                '--with-provenance'
              ]);
              assert.equal(result.status, 0, result.stderr);
              return JSON.parse(result.stdout) as {
                config: { agents: Record<string, unknown>; launcher: string };
                keys: {
                  path: string[];
                  sourcePath?: string[];
                  layer: string;
                  profile: string | null;
                }[];
              };
            };
            write(box, wrap(legacy));
            const original = read();
            write(box, wrap({ roles }));
            const inherited = read();
            assert.equal(inherited.config.launcher, original.config.launcher);
            assert.deepEqual(inherited.config.agents, { roles, ...legacy });
            for (const path of original.keys
              .map(({ path }) => path)
              .filter(([root]) => root === 'agents')) {
              const entry = inherited.keys.find(
                ({ path: k }) => k.join('.') === path.join('.')
              );
              assert.ok(entry?.sourcePath);
              assert.equal(
                entry.sourcePath.slice(0, 2).join('.'),
                'agents.roles'
              );
              assert.equal(entry.layer, layer);
              assert.equal(entry.profile, profile);
            }
          }
        }
        write(box, {});
      }
    });

    test('role entries replace across files and overlay within a file', () => {
      const box = open(null);
      writeGlobal(box, {
        agents: {
          roles: { implement: { run: 'claude:global', hard: 'claude:hard' } }
        }
      });
      commit(box, {
        agents: { roles: { implement: { run: 'claude:repo' } } },
        profiles: {
          p: { agents: { roles: { implement: { hard: 'claude:profile' } } } }
        }
      });
      const effective = (env = {}) =>
        JSON.parse(resolve(box, env, box.resolver).stdout).agents[
          'implement-issue'
        ];
      assert.deepEqual(effective(), { run: 'claude:repo' });
      assert.deepEqual(effective({ TITUSKIRCH_SKILLS_PROFILE: 'p' }), {
        run: 'claude:repo',
        hard: 'claude:profile'
      });
    });

    test('a higher layer can replace a committed opt-out with a skill worker', () => {
      const box = open(null);
      commit(box, { agents: { 'review-issue': false } });
      writeLocal(box, { agents: { 'review-issue': { run: 'codex:local' } } });
      const result = resolve(box);
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(JSON.parse(result.stdout).agents['review-issue'], {
        run: 'codex:local'
      });
    });

    test('a legacy no-effect escalation remains explicit and blocks role inheritance', () => {
      const box = open(null);
      writeGlobal(box, { agents: { 'write-docs': { escalate: pair } } });
      commit(box, { agents: { roles: { reasoning: { run: 'claude:role' } } } });
      const result = resolve(box);
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(JSON.parse(result.stdout).agents['write-docs'], {
        escalate: pair
      });
      assert.deepEqual(
        JSON.parse(result.stdout).agents['write-agent-instructions'],
        { run: 'claude:role' }
      );
    });

    test('malformed role assignments retain their provenance beside a legacy escalation', () => {
      for (const reasoning of [{ escalate: pair }, false, null]) {
        const box = open(null);
        writeGlobal(box, { agents: { 'write-docs': { escalate: pair } } });
        const configFile = {
          profiles: { p: { agents: { roles: { reasoning } } } }
        };
        if (reasoning === null) commit(box, configFile);
        else writeLocal(box, configFile);
        const result = resolve(
          box,
          { TITUSKIRCH_SKILLS_PROFILE: 'p' },
          box.resolver,
          ['--with-provenance']
        );
        assert.equal(result.status, 0, result.stderr);
        const { config, keys } = JSON.parse(result.stdout);
        assert.deepEqual(config.agents['write-docs'], { escalate: pair });
        assert.deepEqual(config.agents['write-agent-instructions'], reasoning);
        const suffix = reasoning ? ['escalate'] : [];
        assert.deepEqual(
          keys.find(
            ({ path }: { path: string[] }) =>
              path[1] === 'write-agent-instructions'
          ),
          {
            path: ['agents', 'write-agent-instructions', ...suffix],
            sourcePath: ['agents', 'roles', 'reasoning', ...suffix],
            layer: reasoning === null ? 'repo' : 'local',
            profile: 'p'
          }
        );
      }
    });

    test('an unknown role is reported with its source even in an inactive profile', () => {
      const box = open(null);
      writeLocal(box, {
        profiles: {
          p: { agents: { roles: { typo: { run: 'claude:worker' } } } }
        }
      });
      const result = resolve(box);
      assert.equal(result.status, 12, result.stderr);
      assert.equal(result.stdout, '');
      assert.match(
        result.stderr,
        /\.local\.json: profiles\.p\.agents\.roles\.typo names an unknown worker role/
      );
    });

    test('reach every repo that names none', () => {
      const box = open('minimal.json');
      const agents = {
        'refine-issue': { consensus: pair },
        'implement-issue': { run: 'claude:a@high', hard: 'claude:b@high' }
      };
      writeGlobal(box, { launcher: 'hc', agents });
      const out = parse(resolve(box).stdout);
      assert.equal(out.launcher, 'hc');
      assert.deepEqual(out.agents, agents);
    });

    test('an entry comes whole from the last file that sets it', () => {
      const box = open('minimal.json');
      commit(box, {
        agents: { 'refine-issue': { run: 'claude:repo@high' } }
      });
      writeGlobal(box, {
        agents: {
          'refine-issue': { consensus: pair },
          'review-issue': { run: 'codex:b@high' }
        }
      });
      assert.deepEqual(parse(resolve(box).stdout).agents, {
        'refine-issue': { run: 'claude:repo@high' },
        'review-issue': { run: 'codex:b@high' }
      });

      writeLocal(box, { agents: { 'refine-issue': { consensus: pair } } });
      assert.deepEqual(parse(resolve(box).stdout).agents, {
        'refine-issue': { consensus: pair },
        'review-issue': { run: 'codex:b@high' }
      });
    });

    test('a profile still overlays the entry of its own file, and is explained so', () => {
      const box = open('minimal.json');
      commit(box, {
        agents: { 'implement-issue': { run: 'claude:repo@high' } },
        profiles: {
          p: { agents: { 'implement-issue': { hard: 'claude:hard@high' } } }
        }
      });
      writeLocal(box, {
        defaultProfile: 'p',
        agents: { 'implement-issue': { run: 'claude:local@high' } }
      });
      assert.deepEqual(parse(resolve(box).stdout).agents, {
        'implement-issue': { run: 'claude:repo@high', hard: 'claude:hard@high' }
      });
      const { keys } = JSON.parse(
        resolve(box, {}, box.resolver, ['--explain']).stdout
      ) as { keys: { path: string[]; layer: string }[] };
      assert.deepEqual(
        keys
          .filter((k) => k.path[0] === 'agents')
          .map((k) => [k.path.at(-1), k.layer]),
        [
          ['run', 'repo'],
          ['hard', 'repo']
        ]
      );
    });

    test('a renamed skill is refused there too', () => {
      const box = open('minimal.json');
      writeGlobal(box, { agents: { 'work-review': { run: 'codex:b@high' } } });
      const run = resolve(box);
      assert.equal(run.status, 14, run.stderr);
      assert.equal(run.stdout, '');
      assert.match(
        run.stderr,
        /config\.json: agents\.work-review .*review-issue/
      );
    });
  });

  test('a private key never switches a committed work: false back on', () => {
    const box = open('minimal.json');
    writeFileSync(
      join(box.repo, '.tituskirch-skills.json'),
      JSON.stringify({ language: 'de', work: false })
    );
    writeGlobal(box, { work: { concurrency: 2 } });
    writeLocal(box, { work: { concurrency: 3 } });
    assert.equal(parse(resolve(box).stdout).work, false, 'from a base layer');

    writeLocal(box, {
      defaultProfile: 'fast',
      profiles: { fast: { work: { concurrency: 8 } } }
    });
    assert.equal(
      parse(resolve(box).stdout).work,
      false,
      'from a private profile fragment'
    );

    const explained = JSON.parse(
      resolve(box, {}, box.resolver, ['--explain']).stdout
    ) as { keys: { path: string[]; layer: string }[] };
    assert.deepEqual(
      explained.keys.find((k) => k.path.join('.') === 'work'),
      { path: ['work'], layer: 'repo', profile: null },
      'the committed value is the one explained'
    );
  });

  test('private limits preserve the committed stage decisions', () => {
    const box = open('minimal.json');
    for (const enabled of [false, true]) {
      const base = enabled
        ? { work: { parallel: true }, triageInbox: { comment: true } }
        : { work: false, triageInbox: false };
      writeFileSync(
        join(box.repo, '.tituskirch-skills.json'),
        JSON.stringify({
          ...base,
          profiles: {
            capped: { work: { cap: 2 }, triageInbox: { cap: 2 } },
            configured: {
              work: { parallel: false },
              triageInbox: { comment: false }
            }
          }
        })
      );
      for (const profile of ['', 'capped', 'configured']) {
        for (const cap of [false, true]) {
          for (const concurrency of [false, true]) {
            const localCap = cap ? { cap: 1 } : {};
            const localConcurrency = concurrency ? { concurrency: 3 } : {};
            writeLocal(box, {
              ...(cap || concurrency
                ? { work: { ...localCap, ...localConcurrency } }
                : {}),
              ...(cap ? { triageInbox: localCap } : {})
            });
            const env = { TITUSKIRCH_SKILLS_PROFILE: profile };
            const name = JSON.stringify({ enabled, profile, cap, concurrency });
            const config = parse(resolve(box, env).stdout);
            const limits = parse(
              resolve(box, env, box.resolver, ['--task-limits']).stdout
            );
            const profileCap = profile === 'capped' ? { cap: 2 } : {};
            const work =
              profile === 'configured'
                ? { parallel: false }
                : enabled
                  ? base.work
                  : {};
            const triageInbox =
              profile === 'configured'
                ? { comment: false }
                : enabled
                  ? base.triageInbox
                  : {};
            const disabled = !enabled && profile === '';
            assert.deepEqual(
              {
                work: config.work,
                triageInbox: config.triageInbox,
                disabled: limits.disabled
              },
              {
                work: disabled
                  ? false
                  : {
                      ...work,
                      ...localCap,
                      ...localConcurrency,
                      ...profileCap
                    },
                triageInbox: disabled
                  ? false
                  : { ...triageInbox, ...localCap, ...profileCap },
                disabled: disabled ? ['work', 'triageInbox'] : []
              },
              name
            );
          }
        }
      }
    }
  });

  test('a private file may carry $schema for its editor', () => {
    const box = open('minimal.json');
    writeLocal(box, {
      $schema:
        'https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json',
      attended: false
    });
    assert.equal(resolve(box).status, 0);
  });

  test('a repo-local key with an empty name is rejected and shown', () => {
    const box = open('minimal.json');
    writeLocal(box, { '': 1 });
    const run = resolve(box);
    assert.equal(run.status, 13, run.stderr);
    assert.equal(run.stdout, '');
    assert.match(run.stderr, /may not set ""/);
  });

  test('a private file that is not one object is exit 12, naming it', () => {
    const box = open('minimal.json');
    writeFileSync(join(box.repo, '.tituskirch-skills.local.json'), '[]');
    const run = resolve(box);
    assert.equal(run.status, 12);
    assert.match(
      run.stderr,
      /tituskirch-skills\.local\.json is not one JSON object/
    );
  });

  test('a tracked repo-local file is rejected', () => {
    const box = open('minimal.json');
    writeLocal(box, { attended: false });
    execFileSync('git', ['add', '-f', '.tituskirch-skills.local.json'], {
      cwd: box.repo
    });
    const run = resolve(box);
    assert.equal(run.status, 13, run.stderr);
    assert.equal(run.stdout, '');
    assert.match(run.stderr, /tracked/);
  });

  describe('profiles across layers', () => {
    test('a private layer may define a profile and select it by default', () => {
      const box = open('minimal.json');
      writeLocal(box, {
        defaultProfile: 'fast',
        profiles: { fast: { work: { concurrency: 8 } } }
      });
      const out = parse(resolve(box).stdout);
      assert.equal(work(out).concurrency, 8);
      assert.ok(!('defaultProfile' in out), 'defaultProfile is dropped');
      assert.ok(!('profiles' in out), 'profiles is dropped');
    });

    test('the repo-local default beats the global one', () => {
      const box = open('with-profiles.json');
      writeGlobal(box, { defaultProfile: 'ci' });
      assert.equal(
        work(parse(resolve(box).stdout)).branch,
        'worktree',
        'the global default selects a committed profile'
      );
      writeLocal(box, { defaultProfile: 'unattended' });
      const out = parse(resolve(box).stdout);
      assert.equal(out.attended, false);
      assert.equal(work(out).branch, 'branch:dev');
    });

    test('the environment and CI detection beat a private default', () => {
      const box = open('with-profiles.json');
      writeLocal(box, { defaultProfile: 'unattended' });
      const env = parse(
        resolve(box, { TITUSKIRCH_SKILLS_PROFILE: 'audit' }).stdout
      );
      assert.ok(!('attended' in env));
      assert.equal(env.verify, null);
      const ci = parse(resolve(box, { CI: 'true' }).stdout);
      assert.ok(!('attended' in ci));
      assert.equal(work(ci).branch, 'worktree');
    });

    test('definitions merge by name, and the selected profile applies once, last', () => {
      const box = open('with-profiles.json');
      writeGlobal(box, { profiles: { ci: { work: { concurrency: 1 } } } });
      writeLocal(box, {
        work: { concurrency: 2 },
        profiles: { ci: { work: { concurrency: 3 } } }
      });
      const out = parse(resolve(box, { CI: 'true' }).stdout);
      assert.equal(
        work(out).branch,
        'worktree',
        'the committed fragment applies'
      );
      assert.equal(
        work(out).concurrency,
        3,
        'the repo-local fragment wins the merge by name, over every base layer'
      );

      writeLocal(box, { work: { concurrency: 2 } });
      assert.equal(
        work(parse(resolve(box, { CI: 'true' }).stdout)).concurrency,
        1,
        'a global fragment still lands after the repo-local base'
      );
    });

    test('a private default naming no profile falls back to the base, with a notice', () => {
      const box = open('with-profiles.json');
      writeGlobal(box, { defaultProfile: 'gone' });
      const run = resolve(box);
      assert.equal(run.status, 0, run.stderr);
      assert.equal(work(parse(run.stdout)).branch, 'branch:dev');
      assert.match(run.stderr, /'gone'/);
    });

    test('an undefined name in the environment stays an error', () => {
      const box = open('with-profiles.json');
      writeLocal(box, { defaultProfile: 'ci' });
      const run = resolve(box, { TITUSKIRCH_SKILLS_PROFILE: 'gone' });
      assert.equal(run.status, 11);
      assert.equal(run.stdout, '');
    });

    test('a profile a private layer defines satisfies the environment variable', () => {
      const box = open('minimal.json');
      writeGlobal(box, { profiles: { mine: { attended: false } } });
      const run = resolve(box, { TITUSKIRCH_SKILLS_PROFILE: 'mine' });
      assert.equal(run.status, 0, run.stderr);
      assert.equal(parse(run.stdout).attended, false);
    });
  });

  describe('explain', () => {
    test('reports per leaf key the winning layer and profile, and no values', () => {
      const box = open('with-profiles.json');
      writeGlobal(box, { attended: true });
      writeLocal(box, {
        work: { concurrency: 4 },
        profiles: { ci: { work: { concurrency: 6 } } }
      });
      const run = resolve(box, { CI: 'true' }, box.resolver, ['--explain']);
      assert.equal(run.status, 0, run.stderr);
      const out = JSON.parse(run.stdout) as {
        profile: string | null;
        selectedBy: string | null;
        keys: { path: string[]; layer: string; profile: string | null }[];
      };
      assert.equal(out.profile, 'ci');
      assert.equal(out.selectedBy, 'ci');
      const at = (path: string) =>
        out.keys.find((k) => k.path.join('.') === path);
      assert.deepEqual(at('work.concurrency'), {
        path: ['work', 'concurrency'],
        layer: 'local',
        profile: 'ci'
      });
      assert.deepEqual(at('work.branch'), {
        path: ['work', 'branch'],
        layer: 'repo',
        profile: 'ci'
      });
      assert.deepEqual(at('work.cap'), {
        path: ['work', 'cap'],
        layer: 'repo',
        profile: null
      });
      assert.deepEqual(at('attended'), {
        path: ['attended'],
        layer: 'global',
        profile: null
      });
      assert.deepEqual(
        at('commit.scopeVocab')?.path,
        ['commit', 'scopeVocab'],
        'an array is one leaf'
      );
      assert.ok(
        !run.stdout.includes('pnpm check'),
        'the explanation dumps no values'
      );
    });

    test('names the layer whose default selected the profile', () => {
      const box = open('with-profiles.json');
      writeLocal(box, { defaultProfile: 'unattended' });
      const explain = (env: Record<string, string> = {}) =>
        JSON.parse(resolve(box, env, box.resolver, ['--explain']).stdout) as {
          profile: string | null;
          selectedBy: string | null;
          keys: { path: string[]; layer: string }[];
        };
      const local = explain();
      assert.equal(local.profile, 'unattended');
      assert.equal(local.selectedBy, 'local');
      assert.equal(
        local.keys.find((k) => k.path.join('.') === 'attended')?.layer,
        'repo',
        'the value itself is the committed one'
      );

      writeLocal(box, {});
      writeGlobal(box, { defaultProfile: 'audit' });
      assert.equal(explain().selectedBy, 'global');
      assert.equal(
        explain({ TITUSKIRCH_SKILLS_PROFILE: 'unattended' }).selectedBy,
        'env'
      );

      writeGlobal(box, { defaultProfile: 'gone' });
      const fallback = explain();
      assert.equal(fallback.profile, null);
      assert.equal(
        fallback.selectedBy,
        null,
        'a default that fell back selected nothing'
      );
    });

    test('normal output stays the resolved config', () => {
      const box = open('minimal.json');
      writeLocal(box, { attended: false });
      assert.deepEqual(parse(resolve(box).stdout), {
        language: 'de',
        attended: false
      });
    });
  });

  test('a linked worktree reads the main worktree’s local file and its own committed config', () => {
    const box = open('minimal.json');
    execFileSync('git', ['add', '.tituskirch-skills.json'], { cwd: box.repo });
    execFileSync(
      'git',
      ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'init'],
      { cwd: box.repo }
    );
    const linked = join(box.repo, '..', 'linked');
    execFileSync('git', ['worktree', 'add', '-q', linked], { cwd: box.repo });
    writeFileSync(
      join(linked, '.tituskirch-skills.json'),
      JSON.stringify({ language: 'fr' })
    );
    writeLocal(box, { attended: false });
    writeLocal(box, { attended: true, work: { concurrency: 9 } }, linked);

    const linkedConfig = () => {
      const run = spawnSync('sh', [box.resolver], {
        cwd: linked,
        encoding: 'utf8',
        env: { PATH: process.env.PATH ?? '', XDG_CONFIG_HOME: box.xdg }
      });
      assert.equal(run.status, 0, run.stderr);
      return parse(run.stdout);
    };
    assert.deepEqual(linkedConfig(), { language: 'fr', attended: false });

    rmSync(join(box.repo, '.tituskirch-skills.local.json'));
    writeFileSync(
      join(box.repo, '.tituskirch-skills.local.yaml'),
      'attended: false\n'
    );
    rmSync(join(linked, '.tituskirch-skills.json'));
    writeFileSync(join(linked, '.tituskirch-skills.yml'), 'language: fr\n');
    assert.deepEqual(linkedConfig(), { language: 'fr', attended: false });
  });
});

describe('a committed revision read from a copy', () => {
  // A skill checking an approval resolves the committed file, written out to a temporary copy.
  test('--repo keeps the clone’s private layers and profile selection', () => {
    const box = open('with-profiles.json');
    writeFileSync(
      join(box.repo, '.tituskirch-skills.local.json'),
      JSON.stringify({ defaultProfile: 'unattended' })
    );
    const copy = join(box.xdg, '..', 'committed.json');
    writeFileSync(
      copy,
      readFileSync(join(box.repo, '.tituskirch-skills.json'), 'utf8')
    );

    const bare = resolve(box, {}, box.resolver, [copy]);
    assert.equal(bare.status, 0, bare.stderr);
    assert.ok(!('attended' in parse(bare.stdout)), 'a copy alone has no clone');

    const run = resolve(box, {}, box.resolver, ['--repo', box.repo, copy]);
    assert.equal(run.status, 0, run.stderr);
    assert.equal(parse(run.stdout).attended, false);

    const explained = resolve(box, {}, box.resolver, [
      '--explain',
      '--repo',
      box.repo,
      copy
    ]);
    assert.equal(JSON.parse(explained.stdout).selectedBy, 'local');
  });

  test('--repo without a directory is a usage error', () => {
    const box = open('minimal.json');
    const run = resolve(box, {}, box.resolver, ['--repo']);
    assert.equal(run.status, 2);
    assert.equal(run.stdout, '');
  });
});

// The resolver cannot read the schema — it ships alone inside each skill — so it carries the
// designations as literals. Compare each layer's keys with the schema.
describe('the private-layer designation is the schema’s', () => {
  type Designation = 'x-privateLayer' | 'x-repoLocalLayer';
  type Node = {
    properties?: Record<string, Node>;
    $ref?: string;
    allOf?: Node[];
    oneOf?: Node[];
    'x-privateLayer'?: boolean;
    'x-repoLocalLayer'?: boolean;
  };
  const schema = JSON.parse(
    readFileSync(join(ROOT, 'tituskirch-skills.schema.json'), 'utf8')
  ) as Node & { $defs: Record<string, Node> };
  const marked = (
    node: Node,
    mark: Designation,
    path: string[],
    seen: Set<Node>
  ): string[][] => {
    if (seen.has(node)) return [];
    seen.add(node);
    const own = node[mark] ? [path] : [];
    const target = node.$ref
      ? [schema.$defs[node.$ref.replace('#/$defs/', '')] as Node]
      : [];
    const branches = [...(node.allOf ?? []), ...(node.oneOf ?? []), ...target];
    const children = Object.entries(node.properties ?? {})
      .filter(([key]) => !(path.length === 0 && key === 'profiles'))
      .flatMap(([key, child]) =>
        marked(child, mark, [...path, key], new Set(seen))
      );
    return [
      ...own,
      ...children,
      ...branches.flatMap((b) => marked(b, mark, path, seen))
    ];
  };

  for (const [mark, constant] of [
    ['x-privateLayer', 'PRIVATE_KEYS'],
    ['x-repoLocalLayer', 'LOCAL_KEYS']
  ] as const)
    test(`${constant} lists exactly the keys the schema marks ${mark}`, () => {
      const script = readFileSync(
        join(ROOT, 'scripts', 'resolve-config.sh'),
        'utf8'
      );
      const literal = new RegExp(`^${constant}='(.*)'$`, 'm').exec(script)?.[1];
      assert.ok(literal, `the resolver carries no ${constant} literal`);
      const key = (p: string[]) => p.join('.');
      const fromSchema = [
        ...new Set(marked(schema, mark, [], new Set()).map(key))
      ].sort();
      assert.deepEqual(
        (JSON.parse(literal) as string[][]).map(key).sort(),
        fromSchema
      );
      assert.ok(fromSchema.length > 0, 'the schema marks some key');
    });
});

describe('the global layer without XDG_CONFIG_HOME', () => {
  test('is read from ~/.config/tituskirch-skills/config.json', () => {
    const box = open('minimal.json');
    const home = join(box.xdg, 'home');
    mkdirSync(join(home, '.config', 'tituskirch-skills'), { recursive: true });
    writeFileSync(
      join(home, '.config', 'tituskirch-skills', 'config.json'),
      '{"attended":false}'
    );
    const env = { HOME: home, XDG_CONFIG_HOME: '' };
    assert.equal(parse(resolve(box, env).stdout).attended, false);
  });
});

test('removed release endpoints stop resolution even in unselected profiles', () => {
  const box = open(null);
  const config = {
    release: { head: 'dev', stages: ['dev', 'staging', 'main'] },
    profiles: { publish: { release: { base: 'main' } } }
  };
  writeFileSync(
    join(box.repo, '.tituskirch-skills.json'),
    JSON.stringify(config)
  );

  const result = resolve(box);
  assert.equal(result.status, 14, result.stderr);
  assert.match(result.stderr, /release\.head/);
  assert.match(result.stderr, /profiles\.publish\.release\.base/);
  assert.match(result.stderr, /tituskirch-skills-setup reconcile/);
  assert.equal(result.stdout, '');

  const document = resolve(box, {}, box.resolver, ['--document']);
  assert.equal(document.status, 0, document.stderr);
  assert.deepEqual(parse(document.stdout), config);
});

test('private legacy endpoints are refused without printing their values', () => {
  const global = open(null);
  const dir = join(global.xdg, 'tituskirch-skills');
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, 'config.yaml'),
    'profiles:\n  ship:\n    release:\n      head: private-branch\n'
  );

  const local = open(null);
  writeFileSync(
    join(local.repo, '.tituskirch-skills.local.json'),
    '{"release":{"base":"private-branch"}}'
  );

  for (const [box, key] of [
    [global, /profiles\.ship\.release\.head/],
    [local, /release\.base/]
  ] as const) {
    const result = resolve(box);
    assert.equal(result.status, 13, result.stderr);
    assert.match(result.stderr, key);
    assert.match(result.stderr, /tituskirch-skills-setup reconcile/);
    assert.doesNotMatch(result.stderr, /private-branch/);
    assert.equal(result.stdout, '');
  }
});

test('release profiles replace the route as a whole and can still disable release', () => {
  const box = open(null);
  writeFileSync(
    join(box.repo, '.tituskirch-skills.json'),
    JSON.stringify({
      pr: { base: 'dev' },
      release: {
        stages: ['dev', 'staging', 'main'],
        promote: 'auto',
        timeout: 90
      },
      profiles: {
        direct: { release: { stages: ['stable'], promote: false } },
        off: { release: false }
      }
    })
  );

  const direct = resolve(box, { TITUSKIRCH_SKILLS_PROFILE: 'direct' });
  assert.equal(direct.status, 0, direct.stderr);
  assert.deepEqual(parse(direct.stdout), {
    pr: { base: 'dev' },
    release: { stages: ['stable'], promote: false, timeout: 90 }
  });

  const off = resolve(box, { TITUSKIRCH_SKILLS_PROFILE: 'off' });
  assert.equal(off.status, 0, off.stderr);
  assert.equal(parse(off.stdout).release, false);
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

  test('attendance requires an explicit invocation signal even on CI', () => {
    const box = open(null);
    const ask = (env: Record<string, string>) =>
      resolve(box, { CI: 'true', ...env }, box.resolver, ['--attended']);
    assert.equal(ask({}).stdout, 'true\n');
    assert.equal(ask({ TITUSKIRCH_SKILLS_UNATTENDED: '1' }).stdout, 'false\n');
    assert.equal(ask({ TITUSKIRCH_SKILLS_UNATTENDED: '0' }).stdout, 'true\n');
    assert.equal(ask({ TITUSKIRCH_SKILLS_UNATTENDED: 'true' }).status, 2);
    assert.equal(ask({ TITUSKIRCH_SKILLS_PROFILE: 'leftover' }).status, 11);
  });
});
