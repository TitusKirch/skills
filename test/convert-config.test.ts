import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import { ROOT, sandbox, resolve } from './helpers.ts';

const schema = join(ROOT, 'tituskirch-skills.schema.json');

function fixture(t: { after: (fn: () => void) => void }) {
  const box = sandbox(null, 'meta/tituskirch-skills-setup');
  t.after(box.cleanup);
  const script = join(box.skill, 'templates/convert-config.sh');
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    XDG_CONFIG_HOME: box.xdg,
    CI: 'false',
    TITUSKIRCH_SKILLS_PROFILE: ''
  };
  const run = (...args: string[]) =>
    spawnSync(
      'sh',
      [script, ...args, ...(args[0] === 'status' ? [] : [schema])],
      {
        cwd: box.repo,
        encoding: 'utf8',
        env
      }
    );
  const hook = (command: string, code: string) => {
    const bin = join(box.xdg, 'bin');
    mkdirSync(bin, { recursive: true });
    const real = execFileSync('sh', ['-c', `command -v ${command}`], {
      encoding: 'utf8'
    }).trim();
    writeFileSync(join(bin, command), `#!/bin/sh\nreal='${real}'\n${code}\n`, {
      mode: 0o700
    });
    env.PATH = bin + ':' + process.env.PATH;
  };
  const unhook = () => {
    env.PATH = process.env.PATH;
  };
  const checked = (...args: string[]) => {
    const result = run(...args);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  };
  return { ...box, run, checked, hook, unhook, script, env };
}

const token = (plan: string) => {
  const match = /^Confirm: (\w+)$/m.exec(plan);
  assert.ok(match, plan);
  return match[1]!;
};

test('a repository conversion previews and preserves typed settings and provenance', (t) => {
  const box = fixture(t);
  const source = join(box.repo, '.tituskirch-skills.json');
  const destination = join(box.repo, '.tituskirch-skills.yaml');
  const original =
    '{"work":false,"verifyRefs":null,"profiles":{"ci":{"verifyRefs":["origin/dev","origin/main"]}}}\n';
  writeFileSync(source, original);
  const before = resolve(box, { CI: 'true' }, box.resolver, [
    '--with-provenance'
  ]);
  const plan = box.checked('plan', 'repo', 'yaml');
  assert.match(plan, /\.tituskirch-skills\.json/);
  assert.match(plan, /\.tituskirch-skills\.yaml/);
  assert.equal(readFileSync(source, 'utf8'), original);
  assert.equal(existsSync(destination), false);
  box.checked('apply', 'repo', 'yaml', token(plan));
  assert.equal(existsSync(source), false);
  assert.deepEqual(
    resolve(box, { CI: 'true' }, box.resolver, ['--with-provenance']),
    before
  );
  box.checked(
    'apply',
    'repo',
    'json',
    token(box.checked('plan', 'repo', 'json'))
  );
  assert.deepEqual(
    JSON.parse(readFileSync(source, 'utf8')),
    JSON.parse(original)
  );
});

for (const layer of ['global', 'repo', 'local']) {
  test(`${layer} YAML comments and inactive profiles survive through the retained original`, (t) => {
    const box = fixture(t);
    const global = join(box.xdg, 'tituskirch-skills');
    mkdirSync(global, { recursive: true });
    const repo = join(box.repo, '.tituskirch-skills');
    const local = repo + '.local';
    const stems = { global: join(global, 'config'), repo, local } as const;
    const stem = stems[layer as keyof typeof stems];
    const yaml = {
      global:
        '# hidden-comment\nattended: false # hidden-inline\ndefaultProfile: fast\nprofiles:\n  fast:\n    agents:\n      implement-issue:\n        run: "codex:hidden-value"\n',
      repo: '# shared\nwork: false # off\nprofiles:\n  ci:\n    verifyRefs: null\n',
      local:
        '# hidden-comment\nverifyRefs: [origin/dev, origin/main] # hidden-inline\nprofiles:\n  inactive:\n    verifyRefs: null\n'
    };
    writeFileSync(join(box.repo, '.gitignore'), '.tituskirch-skills.local.*\n');
    for (const name of Object.keys(stems) as (keyof typeof stems)[]) {
      writeFileSync(stems[name] + '.yml', yaml[name]);
    }
    const before = ['', 'ci', 'fast', 'inactive'].map((profile) =>
      resolve(
        box,
        { TITUSKIRCH_SKILLS_PROFILE: profile, CI: 'false' },
        box.resolver,
        ['--with-provenance']
      )
    );
    for (const response of before)
      assert.equal(response.status, 0, response.stderr);
    const first = box.checked('plan', layer, 'json');
    assert.match(first, /Discarded comment at line 1/);
    assert.match(first, /Discarded comment at line 2/);
    assert.doesNotMatch(first, /hidden-(comment|inline|value)/);
    const result = box.checked('apply', layer, 'json', token(first));
    const backup = /^Original: (.+)$/m.exec(result)?.[1];
    assert.ok(backup, result);
    assert.equal(
      readFileSync(backup, 'utf8'),
      yaml[layer as keyof typeof yaml]
    );
    for (const name of Object.keys(stems) as (keyof typeof stems)[]) {
      if (name !== layer)
        assert.equal(readFileSync(stems[name] + '.yml', 'utf8'), yaml[name]);
    }
    const typed = JSON.parse(readFileSync(stem + '.json', 'utf8'));
    box.checked(
      'apply',
      layer,
      'yml',
      token(box.checked('plan', layer, 'yml'))
    );
    const after = ['', 'ci', 'fast', 'inactive'].map((profile) =>
      resolve(
        box,
        { TITUSKIRCH_SKILLS_PROFILE: profile, CI: 'false' },
        box.resolver,
        ['--with-provenance']
      )
    );
    assert.deepEqual(after, before);
    const document = resolve(box, {}, box.resolver, [
      '--document',
      stem + '.yml'
    ]);
    assert.deepEqual(JSON.parse(document.stdout), typed);
  });
}

test('stale consent, an equivalent competing file and invalid source leave the layer intact', (t) => {
  const box = fixture(t);
  const stem = join(box.repo, '.tituskirch-skills');
  const source = stem + '.json';
  writeFileSync(source, '{"work":false}');
  const consent = token(box.checked('plan', 'repo', 'yaml'));
  writeFileSync(source, '{"work":false}\n');
  assert.match(
    box.run('apply', 'repo', 'yaml', consent).stderr,
    /fresh confirmation/
  );
  assert.equal(existsSync(stem + '.yaml'), false);
  writeFileSync(stem + '.yml', 'work: false\n');
  assert.match(
    box.run('apply', 'repo', 'yaml', consent).stderr,
    /\.json[\s\S]*\.yml/
  );
  assert.match(box.checked('status', 'repo'), /No recorded conversion/);
  assert.equal(readFileSync(stem + '.yml', 'utf8'), 'work: false\n');

  const invalid = fixture(t);
  const bad = join(invalid.repo, '.tituskirch-skills.json');
  writeFileSync(bad, '{"profiles":{"inactive":{"work":{"branch":"unknown"}}}}');
  assert.match(
    invalid.run('plan', 'repo', 'yaml').stderr,
    /fails the config schema/
  );
  assert.equal(
    existsSync(join(invalid.repo, '.tituskirch-skills.yaml')),
    false
  );
});

test('a private layer needs allowed settings and an ignored, untracked destination', (t) => {
  const box = fixture(t);
  const source = join(box.repo, '.tituskirch-skills.local.json');
  const dest = '.tituskirch-skills.local.yaml';
  writeFileSync(source, '{"work":false}');
  assert.match(box.run('plan', 'local', 'yaml').stderr, /must be ignored/);
  writeFileSync(join(box.repo, '.gitignore'), dest + '\n');
  assert.match(
    box.run('plan', 'local', 'yaml').stderr,
    /refused by the resolver/
  );
  writeFileSync(source, '{"verifyRefs":null}');
  writeFileSync(join(box.repo, dest), '{}\n');
  execFileSync('git', ['add', '-f', dest], { cwd: box.repo });
  execFileSync('rm', [join(box.repo, dest)]);
  assert.match(box.run('plan', 'local', 'yaml').stderr, /is tracked/);
  assert.equal(readFileSync(source, 'utf8'), '{"verifyRefs":null}');
});

for (const boundary of ['journal', 'published', 'retired', 'cleanup']) {
  test(`an interruption at ${boundary} retains a recoverable private original`, (t) => {
    const box = fixture(t);
    const directory = join(box.xdg, 'tituskirch-skills');
    mkdirSync(directory, { recursive: true });
    const source = join(directory, 'config.yml');
    const destination = join(directory, 'config.json');
    const original = '# byte-for-byte\nattended: false\n';
    writeFileSync(source, original);
    const consent = token(box.checked('plan', 'global', 'json'));
    const hook = {
      journal: ['link', '*/pending'],
      published: ['link', '*/config.json'],
      retired: ['rm', '*/config.yml'],
      cleanup: ['rm', '*/restored']
    }[boundary]!;
    box.hook(
      hook[0]!,
      `"$real" "$@" || exit $?\nfor path do case "$path" in ${hook[1]}) kill -KILL "$PPID";; esac; done`
    );
    const cut = box.run('apply', 'global', 'json', consent);
    assert.equal(cut.signal, 'SIGKILL', cut.stderr);
    box.unhook();
    assert.ok(existsSync(source) || existsSync(destination));
    const report = box.checked('status', 'global');
    assert.match(report, /Complete or restore/);
    const recovery = boundary === 'retired' ? 'complete' : 'restore';
    const result = box.checked(recovery, 'global', token(report));
    const backup = /^Original: (.+)$/m.exec(result)?.[1];
    assert.ok(backup, result);
    assert.equal(readFileSync(backup, 'utf8'), original);
    if (recovery === 'complete') {
      assert.equal(existsSync(source), false);
      assert.deepEqual(JSON.parse(readFileSync(destination, 'utf8')), {
        attended: false
      });
    } else {
      assert.equal(readFileSync(source, 'utf8'), original);
      assert.equal(existsSync(destination), false);
    }
    assert.match(box.checked('status', 'global'), /No recorded conversion/);
  });
}

test('interrupted local staging cannot add private bytes to the Git index', (t) => {
  const box = fixture(t);
  const source = join(box.repo, '.tituskirch-skills.local.json');
  const destination = join(box.repo, '.tituskirch-skills.local.yaml');
  writeFileSync(
    join(box.repo, '.gitignore'),
    '.tituskirch-skills.local.json\n.tituskirch-skills.local.yaml\n'
  );
  writeFileSync(source, '{"verifyRefs":["private-ref"]}');
  const consent = token(box.checked('plan', 'local', 'yaml'));
  box.hook(
    'link',
    `"$real" "$@" || exit $?
    case "$2" in */candidate) kill -KILL "$PPID";; esac`
  );
  assert.equal(box.run('apply', 'local', 'yaml', consent).signal, 'SIGKILL');
  box.unhook();
  assert.equal(existsSync(destination), false);
  execFileSync('git', ['add', '-A'], { cwd: box.repo });
  assert.equal(
    execFileSync('git', ['ls-files'], { cwd: box.repo, encoding: 'utf8' }),
    '.gitignore\n'
  );
  const recovery = token(box.checked('status', 'local'));
  box.checked('restore', 'local', recovery);
  assert.equal(readFileSync(source, 'utf8'), '{"verifyRefs":["private-ref"]}');
});

test('a concurrent apply keeps the first conversion and refuses a different extension', async (t) => {
  const box = fixture(t);
  const source = join(box.repo, '.tituskirch-skills.json');
  writeFileSync(source, '{"work":false}');
  const first = token(box.checked('plan', 'repo', 'yaml'));
  const second = token(box.checked('plan', 'repo', 'yml'));
  const ready = join(box.xdg, 'ready');
  const go = join(box.xdg, 'go');
  box.hook(
    'link',
    `case "$2" in */pending)
    touch '${ready}'
    while [ ! -f '${go}' ]; do sleep 0.02; done ;;
  esac
  exec "$real" "$@"`
  );
  const winner = spawn(
    'sh',
    [box.script, 'apply', 'repo', 'yaml', first, schema],
    {
      cwd: box.repo,
      env: box.env,
      stdio: 'ignore'
    }
  );
  const result = new Promise((resolve) => winner.once('exit', resolve));
  try {
    for (let attempt = 0; attempt < 300 && !existsSync(ready); attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.ok(existsSync(ready), 'first writer must reach publication');
    const rejected = box.run('apply', 'repo', 'yml', second);
    assert.match(rejected.stderr, /live writer/);
    assert.equal(existsSync(join(box.repo, '.tituskirch-skills.yml')), false);
  } finally {
    writeFileSync(go, '');
    await result;
  }
  assert.equal(await result, 0);
  assert.equal(
    readFileSync(join(box.repo, '.tituskirch-skills.yaml'), 'utf8'),
    '"work": false\n'
  );
  assert.equal(existsSync(source), false);
});

test('recovery refuses a competing destination even when its bytes are identical', (t) => {
  const box = fixture(t);
  const source = join(box.repo, '.tituskirch-skills.json');
  const destination = join(box.repo, '.tituskirch-skills.yaml');
  writeFileSync(source, '{"work":false}');
  const consent = token(box.checked('plan', 'repo', 'yaml'));
  box.hook(
    'link',
    `"$real" "$@" || exit $?
    case "$2" in *.yaml) kill -KILL "$PPID";; esac`
  );
  assert.equal(box.run('apply', 'repo', 'yaml', consent).signal, 'SIGKILL');
  box.unhook();
  assert.equal(resolve(box).status, 12);
  const recovery = token(box.checked('status', 'repo'));
  const published = readFileSync(destination, 'utf8');
  execFileSync('rm', [destination]);
  writeFileSync(destination, published);
  assert.match(
    box.run('restore', 'repo', recovery).stderr,
    /cannot prove ownership/
  );
  assert.equal(readFileSync(source, 'utf8'), '{"work":false}');
  assert.equal(readFileSync(destination, 'utf8'), published);
});

test('a failed source retirement rolls back the published file', (t) => {
  const box = fixture(t);
  const source = join(box.repo, '.tituskirch-skills.json');
  writeFileSync(source, '{"work":false}');
  const before = resolve(box);
  const consent = token(box.checked('plan', 'repo', 'yaml'));
  box.hook(
    'rm',
    `case "$1" in */.tituskirch-skills.json) exit 1 ;; esac
    exec "$real" "$@"`
  );
  const result = box.run('apply', 'repo', 'yaml', consent);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /could not retire/);
  assert.deepEqual(resolve(box), before);
  assert.equal(existsSync(join(box.repo, '.tituskirch-skills.yaml')), false);
  assert.match(box.checked('status', 'repo'), /No recorded conversion/);
});

for (const edit of ['edit', 'replace']) {
  test(`status explains how to preserve a source ${edit} and clear an interrupted conversion`, (t) => {
    const box = fixture(t);
    const source = join(box.repo, '.tituskirch-skills.json');
    const destination = join(box.repo, '.tituskirch-skills.yaml');
    const original = '{"work":false}';
    const changed = edit === 'edit' ? '{"verifyRefs":null}' : original;
    writeFileSync(source, original);
    const consent = token(box.checked('plan', 'repo', 'yaml'));
    box.hook(
      'link',
      `"$real" "$@" || exit $?
      case "$2" in */pending) kill -KILL "$PPID";; esac`
    );
    assert.equal(box.run('apply', 'repo', 'yaml', consent).signal, 'SIGKILL');
    box.unhook();
    const recovery = token(box.checked('status', 'repo'));
    if (edit === 'replace') {
      writeFileSync(source + '.save', changed);
      renameSync(source + '.save', source);
    } else writeFileSync(source, changed);
    const result = box.run('status', 'repo');
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /intervening (edit|replacement)/);
    assert.ok(result.stderr.includes(source));
    assert.ok(result.stderr.includes(destination));
    assert.match(result.stderr, /verify ordinary resolution/i);
    assert.doesNotMatch(result.stdout + result.stderr, /Confirm:/);
    const backup = /^Retained original: (.+)\/bytes$/m.exec(result.stderr)?.[1];
    const pending = /^Pending record: (.+)$/m.exec(result.stderr)?.[1];
    assert.ok(backup, result.stderr);
    assert.ok(pending, result.stderr);
    assert.equal(readFileSync(join(backup, 'bytes'), 'utf8'), original);
    assert.notEqual(box.run('restore', 'repo', recovery).status, 0);
    assert.equal(readFileSync(source, 'utf8'), changed);
    assert.equal(resolve(box).status, 0);
    renameSync(pending, join(backup, 'manual-recovery'));
    assert.match(box.checked('plan', 'repo', 'yaml'), /Confirm:/);
    assert.equal(existsSync(destination), false);
  });
}

test('resolution stops when a recorded switch has no recognized file', (t) => {
  const box = fixture(t);
  const source = join(box.repo, '.tituskirch-skills.json');
  writeFileSync(source, '{"work":false}');
  const consent = token(box.checked('plan', 'repo', 'yaml'));
  box.hook(
    'link',
    `"$real" "$@" || exit $?
    case "$2" in */pending) kill -KILL "$PPID";; esac`
  );
  assert.equal(box.run('apply', 'repo', 'yaml', consent).signal, 'SIGKILL');
  box.unhook();
  execFileSync('rm', [source]);
  const result = resolve(box);
  assert.equal(result.status, 12, result.stderr);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /config at .* is being switched/);
  assert.match(
    box.run('status', 'repo').stderr,
    /neither .* is active[\s\S]*Retained original:/
  );
});
