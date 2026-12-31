import { after, test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  closeSync,
  cpSync,
  existsSync,
  fstatSync,
  linkSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
  writeSync
} from 'node:fs';
import { join } from 'node:path';
import { ROOT, sandbox, resolve, type Sandbox } from './helpers.ts';

const schema = join(ROOT, 'tituskirch-skills.schema.json');

function fixture(t: TestContext) {
  const box = sandbox(null, 'meta/update-tituskirch-skills');
  t.after(box.cleanup);
  return converter(box);
}

const commands = new Map<string, string>();

function converter(box: Sandbox) {
  const script = join(box.skill, 'templates/convert-config.sh');
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    TITUSKIRCH_SKILLS_UNATTENDED: '0',
    XDG_CONFIG_HOME: box.xdg,
    CI: 'false',
    TITUSKIRCH_SKILLS_PROFILE: undefined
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
    let real = commands.get(command);
    if (!real) {
      real = execFileSync('sh', ['-c', `command -v ${command}`], {
        encoding: 'utf8'
      }).trim();
      commands.set(command, real);
    }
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

// During a switch the tree may conflict while HEAD remains readable.
const worktreeDocument = (box: Sandbox) =>
  resolve(box, {}, box.resolver, ['--document', '--repo', box.repo]);

const token = (plan: string) => {
  const match = /^Confirm: (\w+)$/m.exec(plan);
  assert.ok(match, plan);
  return match[1]!;
};

const configLayers = ['repo'] as const;

function layerPaths(box: ReturnType<typeof fixture>) {
  const global = join(box.xdg, 'tituskirch-skills');
  mkdirSync(global, { recursive: true });
  const repo = join(box.repo, '.tituskirch-skills');
  return { global: join(global, 'config'), repo, local: repo + '.local' };
}

const documents = {
  global: {
    json: {
      attended: false,
      defaultProfile: 'fast',
      profiles: {
        fast: { agents: { 'implement-issue': { run: 'codex:hidden-value' } } }
      }
    },
    yaml: '# hidden-comment\nattended: false # hidden-inline\ndefaultProfile: fast\nprofiles:\n  fast:\n    agents:\n      implement-issue:\n        run: "codex:hidden-value"\n'
  },
  repo: {
    json: {
      work: false,
      verifyRefs: null,
      taskAllowance: 2
    },
    yaml: '# shared\nwork: false # off\nverifyRefs: null\ntaskAllowance: 2\n'
  },
  local: {
    json: {
      verifyRefs: ['origin/private'],
      profiles: { inactive: { verifyRefs: null } }
    },
    yaml: '# hidden-comment\nverifyRefs: [origin/private] # hidden-inline\nprofiles:\n  inactive:\n    verifyRefs: null\n'
  }
};

test('conversion preserves a valid task allowance and rejects zero at the root', (t) => {
  const box = fixture(t);
  const { repo } = layerPaths(box);
  const doc = (taskAllowance: number) =>
    JSON.stringify({
      taskAllowance
    });
  writeFileSync(repo + '.json', doc(2));
  const plan = box.checked('plan', 'repo', 'yaml');
  box.checked('apply', 'repo', 'yaml', token(plan));
  const converted = readFileSync(repo + '.yaml', 'utf8');
  assert.match(converted, /"taskAllowance": 2/);
  const invalid = converted.replace('"taskAllowance": 2', '"taskAllowance": 0');
  writeFileSync(repo + '.yaml', invalid);
  const refused = box.run('plan', 'repo', 'json');
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /fails the config schema/);
  assert.equal(readFileSync(repo + '.yaml', 'utf8'), invalid);
});

for (const layer of configLayers) {
  for (const [first, second] of [
    ['json', 'yaml'],
    ['yml', 'json']
  ] as const) {
    test(`${layer} round-trips ${first} → ${second} → ${first} with typed settings and provenance`, (t) => {
      const box = fixture(t);
      const stems = layerPaths(box);
      const source = stems[layer] + '.' + first;
      const destination = stems[layer] + '.' + second;
      const document = documents[layer];
      const original =
        first === 'json' ? JSON.stringify(document.json) + '\n' : document.yaml;
      writeFileSync(
        join(box.repo, '.gitignore'),
        '.tituskirch-skills.local.*\n'
      );
      for (const other of ['global', 'local'] as const) {
        writeFileSync(stems[other] + '.yml', documents[other].yaml);
      }
      writeFileSync(source, original);

      const effective = () => {
        const response = resolve(box, {}, box.resolver, ['--with-provenance']);
        assert.equal(response.status, 0, response.stderr);
        return JSON.parse(response.stdout);
      };
      const typed = (path: string) => {
        const response = resolve(box, {}, box.resolver, ['--document', path]);
        assert.equal(response.status, 0, response.stderr);
        assert.deepEqual(JSON.parse(response.stdout), document.json);
      };
      const before = effective();
      const preview = box.checked('plan', layer, second);
      assert.ok(preview.includes(source));
      assert.ok(preview.includes(destination));
      if (first === 'yml') {
        assert.deepEqual(
          [...preview.matchAll(/^Discarded comment at line (\d+)/gm)].map(
            (match) => match[1]
          ),
          ['1', '2']
        );
      }
      assert.doesNotMatch(preview, /hidden-|origin\/private/);
      assert.equal(readFileSync(source, 'utf8'), original);
      assert.equal(existsSync(destination), false);
      assert.match(box.checked('status', layer), /No recorded conversion/);
      const result = box.checked('apply', layer, second, token(preview));
      const backup = /^Original: (.+)$/m.exec(result)?.[1];
      assert.ok(backup, result);
      assert.equal(readFileSync(backup, 'utf8'), original);
      assert.equal(existsSync(source), false);
      typed(destination);
      assert.deepEqual(effective(), before);

      box.checked(
        'apply',
        layer,
        first,
        token(box.checked('plan', layer, first))
      );
      assert.equal(existsSync(destination), false);
      typed(source);
      assert.deepEqual(effective(), before);
      for (const other of ['global', 'local'] as const) {
        assert.equal(
          readFileSync(stems[other] + '.yml', 'utf8'),
          documents[other].yaml
        );
      }
    });
  }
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
  writeFileSync(bad, '{"work":{"branch":"unknown"}}');
  assert.match(
    invalid.run('plan', 'repo', 'yaml').stderr,
    /fails the config schema/
  );
  assert.equal(
    existsSync(join(invalid.repo, '.tituskirch-skills.yaml')),
    false
  );
});

test('missing or declined confirmation leaves the preview entirely read-only', (t) => {
  const box = fixture(t);
  const stem = layerPaths(box).repo;
  writeFileSync(stem + '.json', '{"work":false}');
  const before = resolve(box);
  box.checked('plan', 'repo', 'yaml');
  for (const approval of ['', 'declined']) {
    assert.match(
      box.run('apply', 'repo', 'yaml', approval).stderr,
      /fresh confirmation/
    );
  }
  assert.equal(readFileSync(stem + '.json', 'utf8'), '{"work":false}');
  assert.equal(existsSync(stem + '.yaml'), false);
  assert.equal(existsSync(join(box.repo, '.git', 'tituskirch-skills')), false);
  assert.deepEqual(resolve(box), before);
});

test('missing, malformed and ambiguous sources are refused without staging', (t) => {
  const box = fixture(t);
  const stem = layerPaths(box).repo;
  assert.match(box.run('plan', 'repo', 'yaml').stderr, /found: none/);
  writeFileSync(stem + '.json', '{"work":');
  assert.match(
    box.run('plan', 'repo', 'yaml').stderr,
    /\.json is refused by the resolver/
  );
  assert.equal(readFileSync(stem + '.json', 'utf8'), '{"work":');
  writeFileSync(stem + '.json', '{"work":false}');
  assert.match(
    box.run('plan', 'repo', 'json').stderr,
    /choose the other format/
  );
  writeFileSync(stem + '.yml', 'work: false\n');
  const conflict = box.run('plan', 'repo', 'yaml');
  assert.notEqual(conflict.status, 0);
  assert.ok(conflict.stderr.includes(stem + '.json'));
  assert.ok(conflict.stderr.includes(stem + '.yml'));
  assert.equal(readFileSync(stem + '.json', 'utf8'), '{"work":false}');
  assert.equal(readFileSync(stem + '.yml', 'utf8'), 'work: false\n');
  assert.equal(existsSync(stem + '.yaml'), false);
  assert.equal(existsSync(join(box.repo, '.git', 'tituskirch-skills')), false);
});

const candidateFaults = [
  [
    'invalid destination',
    '*" --document --format yaml "*/render',
    '{"work":{"branch":"unknown"}}',
    /\.yaml fails the config schema/
  ],
  [
    'typed mismatch',
    '*" --document --format yaml "*/render',
    '{"verifyRefs":null}',
    /format changes typed settings/
  ],
  [
    'source snapshot mismatch',
    '*" --document --repo "*',
    '{"verifyRefs":null}',
    /active config changed during preview/
  ]
] as const;

for (const [failure, selector, replacement, diagnostic] of candidateFaults) {
  test(`apply refuses ${failure} before changing the active layer`, (t) => {
    const box = fixture(t);
    const stem = layerPaths(box).repo;
    const source = stem + '.json';
    const dest = stem + '.yaml';
    writeFileSync(source, '{"work":false}');
    const before = resolve(box);
    const consent = token(box.checked('plan', 'repo', 'yaml'));
    const output = `printf '%s\n' '${replacement}'`;
    box.hook(
      'sh',
      `case "$*" in ${selector}) ${output}; exit $?;; esac\nexec "$real" "$@"`
    );
    const result = box.run('apply', 'repo', 'yaml', consent);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, diagnostic);
    if (failure !== 'source snapshot mismatch')
      assert.ok(result.stderr.includes(dest));
    box.unhook();
    assert.equal(readFileSync(source, 'utf8'), '{"work":false}');
    assert.equal(existsSync(dest), false);
    assert.deepEqual(resolve(box), before);
    assert.match(box.checked('status', 'repo'), /No recorded conversion/);
  });
}

test('a source edit during lock acquisition invalidates confirmed bytes', (t) => {
  const box = fixture(t);
  const stem = layerPaths(box).repo;
  const source = stem + '.json';
  writeFileSync(source, '{"work":false}');
  const consent = token(box.checked('plan', 'repo', 'yaml'));
  box.hook(
    'mkdir',
    `"$real" "$@" || exit $?\ncase "$1" in */writer.*) printf '%s\n' '{"verifyRefs":null}' > '${source}';; esac`
  );
  const result = box.run('apply', 'repo', 'yaml', consent);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /changed paths or bytes since preview/);
  assert.equal(readFileSync(source, 'utf8'), '{"verifyRefs":null}\n');
  assert.equal(existsSync(stem + '.yaml'), false);
  assert.match(box.checked('status', 'repo'), /No recorded conversion/);
});

test('all private targets and recovery verbs stop before a read, write or backup', (t) => {
  const box = fixture(t);
  const paths = layerPaths(box);
  for (const layer of ['global', 'local'] as const) {
    const source = paths[layer] + '.json';
    const original = JSON.stringify(documents[layer].json);
    writeFileSync(source, original);
    for (const args of [
      ['plan', layer, 'yaml'],
      ['apply', layer, 'yaml', 'old-token'],
      ['status', layer],
      ['complete', layer, 'old-token'],
      ['restore', layer, 'old-token']
    ]) {
      const result = box.run(...args);
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /read-only/);
      assert.doesNotMatch(
        result.stdout + result.stderr,
        /hidden-|origin\/private/
      );
    }
    assert.equal(readFileSync(source, 'utf8'), original);
    assert.equal(existsSync(paths[layer] + '.yaml'), false);
  }
  assert.equal(
    existsSync(join(box.xdg, '.tituskirch-skills-conversion')),
    false
  );
  assert.equal(existsSync(join(box.repo, '.git/tituskirch-skills')), false);
});

const switchBoundaries = [
  ['retaining bytes', 'cp', '*/original.*/bytes', 'retained'],
  ['recording intent', 'link', '*/pending', 'source'],
  ['writing a candidate', 'cp', '*/preparing.*', 'source'],
  ['staging a candidate', 'link', '*/candidate', 'source'],
  ['publishing', 'link', '', 'both'],
  ['retiring the source', 'mv', 'SOURCE', 'destination'],
  ['recording completion', 'mv', '*/completed', 'destination'],
  ['removing staging files', 'rm', '*/restored', 'destination'],
  ['clearing the record', 'rm', '*/pending', 'completed']
] as const;

// The preview binds the source inode and absolute paths. Give each serial
// interruption a fresh Git repo and XDG tree at those paths, linking only
// the read-only input. Each apply still revalidates the preview itself.
function interruptions(layer: (typeof configLayers)[number]) {
  const seed = sandbox(null, 'meta/update-tituskirch-skills');
  after(seed.cleanup);
  const pristine = join(seed.repo, '..', 'pristine');
  const input = join(seed.repo, '..', 'original');
  const { yaml } = documents[layer];
  writeFileSync(join(seed.repo, '.gitignore'), '.tituskirch-skills.local.*\n');
  renameSync(seed.repo, pristine);
  let preview:
    | { before: ReturnType<typeof resolve>; consent: string }
    | undefined;

  return (t: TestContext) => {
    const box = converter(seed);
    t.after(() => {
      rmSync(box.repo, { recursive: true, force: true });
      rmSync(box.xdg, { recursive: true, force: true });
      assert.equal(readFileSync(input, 'utf8'), yaml);
    });
    cpSync(pristine, box.repo, { recursive: true });
    const stem = layerPaths(box)[layer];
    // SIGKILL bypasses the converter's EXIT trap.
    box.env.TMPDIR = box.xdg;
    const source = stem + '.yml';
    // Reset even the linked bytes in case a failed run modified its source.
    writeFileSync(input, yaml);
    linkSync(input, source);
    if (!preview) {
      const before = resolve(box);
      assert.equal(before.status, 0, before.stderr);
      preview = { before, consent: token(box.checked('plan', layer, 'json')) };
    }
    return { box, source, destination: stem + '.json', ...preview };
  };
}

for (const layer of configLayers) {
  const interrupt = interruptions(layer);
  for (const [boundary, command, pattern, expected] of switchBoundaries) {
    test(`${layer} keeps a valid config or explicit conflict after interruption while ${boundary}`, (t) => {
      const { box, source, destination, before, consent } = interrupt(t);
      const { json, yaml } = documents[layer];
      const match =
        expected === 'both'
          ? `[ "$2" = '${destination}' ]`
          : `for path do case "$path" in ${pattern === 'SOURCE' ? `'${source}'` : pattern}) return 0;; esac; done; return 1`;
      box.hook(
        command,
        `"$real" "$@" || exit $?\nshould_cut() { ${match}; }\nif should_cut "$@"; then kill -KILL "$PPID"; fi`
      );
      const interrupted = box.run('apply', layer, 'json', consent);
      assert.equal(interrupted.signal, 'SIGKILL', interrupted.stderr);
      box.unhook();
      assert.equal(
        existsSync(source),
        ['retained', 'source', 'both'].includes(expected)
      );
      assert.equal(
        existsSync(destination),
        ['both', 'destination', 'completed'].includes(expected)
      );
      const after = expected === 'both' ? worktreeDocument(box) : resolve(box);
      if (expected === 'both') {
        assert.equal(after.status, 12, after.stderr);
        assert.equal(after.stdout, '');
        assert.ok(after.stderr.includes(source));
        assert.ok(after.stderr.includes(destination));
      } else assert.deepEqual(after, before);

      const report = box.checked('status', layer);
      if (expected === 'retained' || expected === 'completed') {
        assert.match(report, /No recorded conversion/);
        if (expected === 'retained') {
          const retained = /^Retained preparation: (.+)$/m.exec(report)?.[1];
          assert.ok(retained, report);
          assert.equal(readFileSync(join(retained, 'bytes'), 'utf8'), yaml);
        } else {
          assert.deepEqual(JSON.parse(readFileSync(destination, 'utf8')), json);
        }
        return;
      }

      assert.match(report, /Complete or restore/);
      if (
        boundary === 'writing a candidate' ||
        boundary === 'staging a candidate'
      ) {
        assert.match(report, /Staged files:/);
      }
      const recovery =
        boundary === 'retiring the source' ? 'complete' : 'restore';
      const result = box.checked(recovery, layer, token(report));
      const backup = /^Original: (.+)$/m.exec(result)?.[1];
      assert.ok(backup, result);
      assert.equal(readFileSync(backup, 'utf8'), yaml);
      assert.equal(existsSync(join(backup, '..', 'stage')), false);
      if (recovery === 'complete') {
        assert.equal(existsSync(source), false);
        assert.deepEqual(JSON.parse(readFileSync(destination, 'utf8')), json);
      } else {
        assert.equal(readFileSync(source, 'utf8'), yaml);
        assert.equal(existsSync(destination), false);
      }
      assert.deepEqual(resolve(box), before);
      assert.match(box.checked('status', layer), /No recorded conversion/);
    });
  }
}

test('an editor save during source retirement is preserved for recovery', (t) => {
  const box = fixture(t);
  const stem = layerPaths(box).repo;
  const source = stem + '.json';
  const destination = stem + '.yaml';
  const original = '{"verifyRefs":["private-original"]}';
  const edit = '{"verifyRefs":["private-editor-save"]}';
  writeFileSync(join(box.repo, '.gitignore'), '.tituskirch-skills.local.*\n');
  writeFileSync(source, original);
  const consent = token(box.checked('plan', 'repo', 'yaml'));
  const editorFile = join(box.xdg, 'editor-save');
  writeFileSync(editorFile, edit);
  box.hook(
    'mv',
    `if [ "$1" = '${source}' ] && [ -f '${destination}' ] && [ -f '${editorFile}' ]; then
  "$real" '${editorFile}' '${source}'
fi
exec "$real" "$@"`
  );
  const result = box.run('apply', 'repo', 'yaml', consent);
  assert.equal(existsSync(editorFile), false, 'the concurrent save ran');
  assert.equal(result.status, 1, result.stdout);
  box.unhook();
  const status = box.run('status', 'repo');
  assert.equal(status.status, 1);
  for (const path of [source, destination])
    assert.ok(status.stderr.includes(path));
  assert.match(status.stderr, /manual recovery/);
  const retained = /^Retained original: (.+)$/m.exec(status.stderr)?.[1];
  const saved = /^Retained file: (.+)$/m.exec(status.stderr)?.[1];
  assert.ok(retained && saved, status.stderr);
  assert.equal(readFileSync(retained, 'utf8'), original);
  assert.equal(readFileSync(saved, 'utf8'), edit);
  assert.doesNotMatch(
    result.stdout + result.stderr + status.stderr,
    /private-editor-save/
  );
});

test('restore preserves a replacement destination saved as retirement starts', (t) => {
  const box = fixture(t);
  const stem = layerPaths(box).repo;
  const source = stem + '.json';
  const destination = stem + '.yaml';
  const original = '{"work":false}';
  writeFileSync(source, original);
  const consent = token(box.checked('plan', 'repo', 'yaml'));
  box.hook(
    'link',
    `"$real" "$@" || exit $?\n[ "$2" != '${destination}' ] || kill -KILL "$PPID"`
  );
  assert.equal(box.run('apply', 'repo', 'yaml', consent).signal, 'SIGKILL');
  box.unhook();
  const recovery = token(box.checked('status', 'repo'));
  const replacement = destination + '.save';
  // Even a byte-identical save is a different file.
  const published = readFileSync(destination, 'utf8');
  writeFileSync(replacement, published);
  const inode = statSync(replacement, { bigint: true }).ino;
  for (const command of ['mv', 'rm']) {
    const editorMove = command === 'mv' ? '"$real"' : 'mv';
    box.hook(
      command,
      `if [ "$1" = '${destination}' ]; then ${editorMove} '${replacement}' "$1"; fi
exec "$real" "$@"`
    );
  }
  const result = box.run('restore', 'repo', recovery);
  assert.equal(existsSync(replacement), false, 'the concurrent save ran');
  assert.equal(result.status, 1, result.stdout);
  const saved = /^Retained file: (.+)$/m.exec(result.stderr)?.[1];
  assert.ok(saved, result.stderr);
  const savedFile = openSync(saved, 'r');
  try {
    assert.equal(fstatSync(savedFile, { bigint: true }).ino, inode);
    assert.equal(readFileSync(savedFile, 'utf8'), published);
  } finally {
    closeSync(savedFile);
  }
  assert.equal(readFileSync(source, 'utf8'), original);
});

test('interrupted staging keeps recovery files out of the Git index', (t) => {
  const box = fixture(t);
  const source = join(box.repo, '.tituskirch-skills.json');
  const destination = join(box.repo, '.tituskirch-skills.yaml');
  writeFileSync(
    join(box.repo, '.gitignore'),
    '.tituskirch-skills.json\n.tituskirch-skills.yaml\n'
  );
  writeFileSync(source, '{"verifyRefs":["private-ref"]}');
  const consent = token(box.checked('plan', 'repo', 'yaml'));
  box.hook(
    'link',
    `"$real" "$@" || exit $?
    case "$2" in */candidate) kill -KILL "$PPID";; esac`
  );
  assert.equal(box.run('apply', 'repo', 'yaml', consent).signal, 'SIGKILL');
  box.unhook();
  assert.equal(existsSync(destination), false);
  execFileSync('git', ['add', '-A'], { cwd: box.repo });
  assert.equal(
    execFileSync('git', ['ls-files'], { cwd: box.repo, encoding: 'utf8' }),
    '.gitignore\n'
  );
  const recovery = token(box.checked('status', 'repo'));
  box.checked('restore', 'repo', recovery);
  assert.equal(readFileSync(source, 'utf8'), '{"verifyRefs":["private-ref"]}');
});

test('an interrupted restore of a repository config resumes with fresh confirmation', (t) => {
  const box = fixture(t);
  const stem = layerPaths(box).repo;
  const source = stem + '.json';
  const destination = stem + '.yaml';
  const original = '{"verifyRefs":["private-ref"]}';
  writeFileSync(join(box.repo, '.gitignore'), '.tituskirch-skills.local.*\n');
  writeFileSync(source, original);
  const before = resolve(box);
  const consent = token(box.checked('plan', 'repo', 'yaml'));
  box.hook(
    'mv',
    `"$real" "$@" || exit $?\n[ "$1" != '${source}' ] || kill -KILL "$PPID"`
  );
  assert.equal(box.run('apply', 'repo', 'yaml', consent).signal, 'SIGKILL');
  box.unhook();
  assert.equal(existsSync(source), false);
  assert.deepEqual(resolve(box), before);
  const firstRecovery = token(box.checked('status', 'repo'));

  box.hook(
    'link',
    `"$real" "$@" || exit $?\n[ "$2" != '${source}' ] || kill -KILL "$PPID"`
  );
  assert.equal(box.run('restore', 'repo', firstRecovery).signal, 'SIGKILL');
  box.unhook();
  assert.equal(readFileSync(source, 'utf8'), original);
  assert.equal(existsSync(destination), true);
  assert.equal(worktreeDocument(box).status, 12);
  assert.match(
    box.run('restore', 'repo', firstRecovery).stderr,
    /recovery state changed/
  );
  const secondRecovery = token(box.checked('status', 'repo'));
  box.hook(
    'mv',
    `"$real" "$@" || exit $?\n[ "$1" != '${destination}' ] || kill -KILL "$PPID"`
  );
  assert.equal(box.run('restore', 'repo', secondRecovery).signal, 'SIGKILL');
  box.unhook();
  assert.deepEqual(resolve(box), before);
  box.checked('restore', 'repo', token(box.checked('status', 'repo')));
  assert.equal(readFileSync(source, 'utf8'), original);
  assert.equal(existsSync(destination), false);
  assert.deepEqual(resolve(box), before);
});

test('publishing and restoring a repository config keep its permission bits', (t) => {
  const box = fixture(t);
  const stem = layerPaths(box).repo;
  const source = stem + '.json';
  const destination = stem + '.yaml';
  writeFileSync(source, '{"work":false}');
  chmodSync(source, 0o644);
  const consent = token(box.checked('plan', 'repo', 'yaml'));
  box.hook(
    'mv',
    `"$real" "$@" || exit $?\n[ "$1" != '${source}' ] || kill -KILL "$PPID"`
  );
  assert.equal(box.run('apply', 'repo', 'yaml', consent).signal, 'SIGKILL');
  box.unhook();
  assert.equal(statSync(destination).mode & 0o777, 0o644);
  box.checked('restore', 'repo', token(box.checked('status', 'repo')));
  assert.equal(statSync(source).mode & 0o777, 0o644);
  assert.equal(existsSync(destination), false);
});

test('recovery clears dead writer records, including after a PID is reused', (t) => {
  const box = fixture(t);
  const stem = layerPaths(box).repo;
  writeFileSync(stem + '.json', '{"work":false}');
  const consent = token(box.checked('plan', 'repo', 'yaml'));
  box.hook(
    'link',
    `"$real" "$@" || exit $?\ncase "$2" in */pending) kill -KILL "$PPID";; esac`
  );
  assert.equal(box.run('apply', 'repo', 'yaml', consent).signal, 'SIGKILL');
  box.unhook();
  const report = box.checked('status', 'repo');
  const storage = /^Retained original: (.+)\/original\.[^/]+\/bytes$/m.exec(
    report
  )?.[1];
  assert.ok(storage, report);
  const dead = readdirSync(storage).find((name) => name.startsWith('writer.'));
  assert.ok(dead);
  const [, host] = dead.split('.');
  // Another running process now has the recorded PID, with a different start time.
  mkdirSync(join(storage, `writer.${host}.${process.pid}.different-start`));
  box.checked('restore', 'repo', token(report));
  assert.deepEqual(
    readdirSync(storage).filter((name) => name.startsWith('writer.')),
    []
  );
  assert.equal(readFileSync(stem + '.json', 'utf8'), '{"work":false}');
  assert.equal(existsSync(stem + '.yaml'), false);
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
  assert.equal(worktreeDocument(box).status, 12);
  const recovery = token(box.checked('status', 'repo'));
  const published = readFileSync(destination, 'utf8');
  unlinkSync(destination);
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
    'mv',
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

for (const fault of ['publish', 'verify', 'provenance']) {
  test(`a failed ${fault} restores the one active source and clears the pending conversion`, (t) => {
    const box = fixture(t);
    const stem = layerPaths(box).repo;
    const source = stem + '.json';
    const destination = stem + '.yaml';
    const original = '{"work":false}';
    writeFileSync(source, original);
    const before = resolve(box);
    const consent = token(box.checked('plan', 'repo', 'yaml'));
    if (fault === 'publish') {
      box.hook(
        'link',
        `[ "$2" != '${destination}' ] || exit 1\nexec "$real" "$@"`
      );
    } else {
      box.hook(
        'sh',
        `if [ "$2" = --with-provenance ] && [ ! -e '${source}' ] && [ -e '${destination}' ]; then\n  ${fault === 'verify' ? 'exit 12' : "echo '{}'; exit 0"}\nfi\nexec "$real" "$@"`
      );
    }
    const result = box.run('apply', 'repo', 'yaml', consent);
    assert.notEqual(result.status, 0);
    assert.match(
      result.stderr,
      fault === 'publish'
        ? /could not publish/
        : /failed verification; restored the original/
    );
    box.unhook();
    assert.equal(readFileSync(source, 'utf8'), original);
    assert.equal(existsSync(destination), false);
    assert.deepEqual(resolve(box), before);
    assert.match(box.checked('status', 'repo'), /No recorded conversion/);
  });
}

for (const intervening of [
  'destination edit',
  'third file',
  'competing publication'
]) {
  test(`recovery preserves an intervening ${intervening}`, (t) => {
    const box = fixture(t);
    const stem = layerPaths(box).repo;
    const source = stem + '.json';
    const destination = stem + '.yaml';
    const third = stem + '.yml';
    const original = '{"work":false}';
    const changed = 'verifyRefs: null\n';
    writeFileSync(source, original);
    const consent = token(box.checked('plan', 'repo', 'yaml'));
    if (intervening === 'competing publication') {
      box.hook(
        'link',
        `if [ "$2" = '${destination}' ]; then printf '%s\n' 'verifyRefs: null' > "$2"; fi\nexec "$real" "$@"`
      );
      const result = box.run('apply', 'repo', 'yaml', consent);
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /cannot publish .* without replacing/);
    } else {
      box.hook(
        'link',
        `"$real" "$@" || exit $?\n[ "$2" != '${destination}' ] || kill -KILL "$PPID"`
      );
      assert.equal(box.run('apply', 'repo', 'yaml', consent).signal, 'SIGKILL');
      writeFileSync(
        intervening === 'third file' ? third : destination,
        changed
      );
    }
    box.unhook();
    const report = box.run('status', 'repo');
    assert.notEqual(report.status, 0);
    assert.match(
      report.stderr,
      intervening === 'third file' ? /competing file/ : /intervening edit at/
    );
    assert.ok(report.stderr.includes(source));
    assert.ok(report.stderr.includes(destination));
    assert.match(report.stderr, /Retained original:/);
    assert.match(report.stderr, /Pending record:/);
    assert.doesNotMatch(report.stdout, /Confirm:/);
    const rejected = box.run('restore', 'repo', consent);
    assert.notEqual(rejected.status, 0);
    assert.equal(readFileSync(source, 'utf8'), original);
    assert.equal(
      readFileSync(intervening === 'third file' ? third : destination, 'utf8'),
      changed
    );
    assert.equal(worktreeDocument(box).status, 12);
  });
}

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
  unlinkSync(source);
  const result = worktreeDocument(box);
  assert.equal(result.status, 12, result.stderr);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /config at .* is being switched/);
  assert.match(
    box.run('status', 'repo').stderr,
    /neither .* is active[\s\S]*Retained original:/
  );
});

function migration(t: TestContext) {
  const box = fixture(t);
  const paths = layerPaths(box);
  const helper = join(box.skill, 'templates/migrate.py');
  const observations = join(box.xdg, 'observations');
  const answers = join(box.xdg, 'answers');
  const candidate = join(box.xdg, 'candidate');
  const source = paths.repo + '.json';
  const inspect = (...args: string[]) =>
    spawnSync('python3', [helper, args[0]!, schema, ...args.slice(1)], {
      cwd: box.repo,
      encoding: 'utf8',
      env: { ...box.env, HOME: box.xdg }
    });
  const preview = () => {
    const result = inspect('preview');
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  };
  const submit = (action: string, receipt?: string) =>
    inspect(
      action,
      candidate,
      ...(receipt ? [receipt] : []),
      '--claims',
      '0',
      ...(existsSync(answers) ? ['--answers', answers] : []),
      ...(existsSync(observations) ? ['--observations', observations] : [])
    );
  // The machine running this may have no Git identity, or one that signs.
  const commit = () => {
    const git = (...args: string[]) =>
      execFileSync('git', args, { cwd: box.repo });
    git('config', 'user.name', 'Fixture');
    git('config', 'user.email', 'fixture@example.test');
    git('config', 'commit.gpgsign', 'false');
    git('add', '-A');
    git('commit', '-qm', 'config');
  };
  return {
    ...box,
    paths,
    preview,
    source,
    candidate,
    observations,
    answers,
    inspect,
    submit,
    commit
  };
}

const questions = (shown: string) =>
  JSON.parse(/^Questions: (\[.*\])$/m.exec(shown)![1]!) as number[];

// Row number of one path, with its scope where personal files or profiles share it.
const rowOf = (shown: string, path: string, scope = 'repo') => {
  const line = shown
    .split('\n')
    .find(
      (entry) => entry.split(' ').slice(1, 3).join(' ') === `${scope} ${path}`
    );
  assert.ok(line, `${scope} ${path}\n${shown}`);
  return Number.parseInt(line, 10);
};

test('every key the resolver retires has a migration rule', (t) => {
  const box = migration(t);
  const script = readFileSync(box.resolver, 'utf8');
  const retired = [...script.matchAll(/rule\([^\n]*?;"([^"\n]+)"\)/g)].flatMap(
    (match) => match[1]!.split(' ')
  );
  assert.ok(retired.length > 25, retired.join(' '));
  for (const value of [3, false]) {
    const doc: Record<string, unknown> = {};
    for (const key of retired) {
      const path = key.split('.');
      let at = doc;
      for (const part of path.slice(0, -1))
        at = (at[part] ??= {}) as Record<string, unknown>;
      // A map that cannot be read is a gap, see migrate-holds.
      at[path.at(-1)!] = key === 'profiles' ? false : value;
    }
    writeFileSync(box.source, JSON.stringify(doc));
    const shown = box.preview();
    // The records owners move these two themselves.
    for (const key of retired)
      assert.match(
        shown,
        /^(?:syncTemplate|featuresOffered)$/.test(key)
          ? new RegExp(`^\\d+ repo ${key} kept its owner`, 'm')
          : new RegExp(`^\\d+ repo ${key} (?:question|joined) `, 'm'),
        key
      );
  }
});

test('settings without a loss disappear unattended in one commit and the label check passes', (t) => {
  const box = migration(t);
  const labels = () => resolve(box, {}, box.resolver, ['--check', 'labels']);
  const kept = {
    pr: { base: 'dev' },
    issue: { tracker: 'local' },
    work: { tracker: 'local', labels: { reviewing: false } }
  };
  writeFileSync(
    box.source,
    JSON.stringify({
      ...kept,
      defaultProfile: 'private-sentinel',
      profiles: { 'private-sentinel': { pr: { base: 'dev' } } },
      grillWith: 'grilling',
      work: {
        ...kept.work,
        parallel: true,
        admission: 'rolling',
        loop: { mode: 'drain' },
        priorityLabels: ['urgent', 'high', 'medium', 'low'].map(
          (name) => 'priority: ' + name
        ),
        labels: { ...kept.work.labels, ready: 'ai: approved' }
      },
      maintainRepo: {
        schedule: {
          'tituskirch-skills-setup': true,
          'merge-deps': { days: 7 }
        }
      }
    })
  );
  box.commit();
  execFileSync('git', ['branch', 'dev'], { cwd: box.repo });
  assert.equal(labels().status, 14);
  const shown = box.preview();
  assert.deepEqual(questions(shown), [], shown);
  assert.doesNotMatch(shown, /private-sentinel/);
  const bytes = JSON.stringify({
    ...kept,
    grilling: true,
    maintainRepo: {
      schedule: { 'update-tituskirch-skills': true, 'merge-deps': true }
    }
  });
  writeFileSync(box.candidate, bytes);
  box.env.TITUSKIRCH_SKILLS_UNATTENDED = '1';
  const confirmed = box.submit('confirm', token(box.submit('preview').stdout));
  assert.equal(confirmed.status, 0, confirmed.stderr);
  const receipt = /^Read-back: (\w+)$/m.exec(confirmed.stdout)![1]!;
  assert.notEqual(box.submit('read-back', receipt).status, 0);
  writeFileSync(box.source, bytes);
  assert.equal(box.submit('read-back', receipt).status, 0);
  // The resolver reads HEAD, so the hold ends with the commit.
  assert.equal(labels().status, 14);
  box.commit();
  assert.equal(labels().status, 0, labels().stderr);
  const again = box.preview();
  assert.match(again, /^Config is current\.$/m);
  assert.doesNotMatch(again, / (?:automatic|question) /);
  assert.equal(readFileSync(box.source, 'utf8'), bytes);
});

test('another order, a lost limit and a profile value stay questions while other changes apply', (t) => {
  const box = migration(t);
  const held = {
    profiles: {
      'private-sentinel': { docs: { language: 'de' }, trustedBots: ['bot'] }
    },
    work: { concurrency: 2, priorityLabels: ['high', 'urgent'] }
  };
  writeFileSync(
    box.source,
    JSON.stringify({
      ...held,
      work: { ...held.work, admission: 'rolling', parallel: true }
    })
  );
  const shown = box.preview();
  assert.match(shown, /concurrency question .*\(2\)/);
  assert.match(shown, /priorityLabels question /);
  assert.match(
    shown,
    /profile\[1\] docs\.language question .*\[move\|take\|keep\]/
  );
  assert.match(
    shown,
    /profile\[1\] trustedBots question .*separately.*\[take\|keep\]/
  );
  assert.equal(questions(shown).length, 4);
  // Unanswered questions keep their key.
  writeFileSync(box.candidate, JSON.stringify(held));
  assert.match(box.submit('preview').stdout, /^Confirm:/m);
  writeFileSync(box.candidate, JSON.stringify({ work: { concurrency: 2 } }));
  assert.match(box.submit('preview').stderr, /changes decisions/);

  writeFileSync(
    box.answers,
    JSON.stringify({
      [rowOf(shown, 'docs.language', 'repo.profile[1]')]: 'move',
      [rowOf(shown, 'trustedBots', 'repo.profile[1]')]: 'take',
      [rowOf(shown, 'work.concurrency')]: 'take'
    })
  );
  const decided = {
    docs: { language: 'de' },
    work: { priorityLabels: held.work.priorityLabels }
  };
  writeFileSync(box.candidate, JSON.stringify(decided));
  const plan = box.submit('preview');
  assert.match(plan.stdout, /^Confirm:/m, plan.stderr);
  box.env.TITUSKIRCH_SKILLS_UNATTENDED = '1';
  assert.match(
    box.submit('confirm', token(plan.stdout)).stderr,
    /operator required/
  );
});

test('YML cleanup preserves the committed cap, refusal and provenance across rollback', (t) => {
  const box = migration(t);
  const source = box.paths.repo + '.yml';
  const keep = 'work:\n  cap: 1\n  diagnosingBugs: false\n';
  const original = keep + '  parallel: true\n';
  const report = () => {
    const run = resolve(box, {}, box.resolver, ['--with-provenance']);
    assert.equal(run.status, 0, run.stderr);
    return JSON.parse(run.stdout);
  };
  writeFileSync(source, original);
  box.commit();
  const before = report();
  assert.deepEqual(before.notices, ['work.parallel']);
  assert.deepEqual(before.holds, {});
  assert.equal(before.config.work.cap, 1);
  assert.equal(before.config.work.diagnosingBugs, false);
  assert.ok(
    before.keys.some(
      ({ path, layer }: { path: string[]; layer: string }) =>
        path.join('.') === 'work.cap' && layer === 'repo'
    )
  );
  writeFileSync(box.candidate, keep);
  const consent = token(box.submit('preview').stdout);
  assert.equal(readFileSync(source, 'utf8'), original);

  const refusal = keep + '  parallel: false\n';
  writeFileSync(source, refusal);
  assert.notEqual(box.submit('confirm', consent).status, 0);
  assert.doesNotMatch(box.submit('preview').stdout, /Confirm:/);
  assert.equal(readFileSync(source, 'utf8'), refusal);
  box.commit();
  assert.deepEqual(report().holds, { work: ['work.parallel'] });
  assert.equal(resolve(box, {}, box.resolver, ['--check', 'work']).status, 14);

  writeFileSync(source, original);
  box.commit();
  const confirmed = box.submit('confirm', token(box.submit('preview').stdout));
  assert.equal(confirmed.status, 0, confirmed.stderr);
  const receipt = /^Read-back: (\w+)$/m.exec(confirmed.stdout)![1]!;
  writeFileSync(source, keep);
  assert.equal(box.submit('read-back', receipt).status, 0);
  box.commit();
  assert.deepEqual(report(), { ...before, notices: [] });
  assert.match(box.preview(), /^Config is current\.$/m);
  assert.equal(readFileSync(source, 'utf8'), keep);
  execFileSync('git', ['revert', '--no-edit', 'HEAD'], { cwd: box.repo });
  assert.deepEqual(report(), before);
  assert.equal(readFileSync(source, 'utf8'), original);
});

test('an unknown key holds the whole config even beside automatic changes', (t) => {
  const box = migration(t);
  const original = '{"work":{"parallel":true,"paralel":"private-sentinel"}}';
  writeFileSync(box.source, original);
  writeFileSync(box.candidate, '{"work":{"paralel":"private-sentinel"}}');
  const held = box.submit('preview');
  assert.equal(held.status, 1);
  assert.match(held.stderr, /no migration rule for work\.paralel/);
  assert.match(held.stderr, /unchanged.*schema.*preview/);
  assert.doesNotMatch(held.stdout + held.stderr, /Confirm:|private-sentinel/);
  assert.equal(readFileSync(box.source, 'utf8'), original);
});

test('a native append permission is reported without effect only where the tracker has none', (t) => {
  const box = migration(t);
  for (const [tracker, idle] of [
    ['github', true],
    ['gitlab', true],
    ['linear', false]
  ] as const) {
    writeFileSync(
      box.source,
      JSON.stringify({
        issue: { tracker, linear: { team: 'ENG' } },
        work: {
          refine: { append: true },
          labels: { repo: 'repo: example' },
          linear: { statuses: ['Todo'] }
        }
      })
    );
    const shown = box.preview();
    assert.equal(/^No effect: work\.refine\.append/m.test(shown), idle, shown);
    assert.match(shown, /^Config is current\.$/m);
  }
});

test('migration inventories every context without disclosing names, commands, model or grant values', (t) => {
  const box = migration(t);
  const selected = 'private-sentinel';
  box.env.TITUSKIRCH_SKILLS_PROFILE = selected;
  const global = box.paths.global + '.json';
  const local = box.paths.local + '.yml';
  const original = JSON.stringify({
    verify: selected,
    work: { refine: { append: true, scope: [selected] } },
    profiles: {
      [selected]: { agents: { [selected]: { run: selected, rounds: 4 } } }
    }
  });
  writeFileSync(global, original);
  writeFileSync(local, 'work:\n  concurrency: 2\n');
  writeFileSync(
    box.source,
    JSON.stringify({
      work: {
        review: {
          hardCap: 4,
          maxRounds: 2,
          timeout: 2400,
          hints: { followUp: { style: 'issue', hardening: { collect: 42 } } }
        },
        parallel: true
      },
      profiles: { [selected]: { triageInbox: { cap: 3 } } }
    })
  );
  const shown = box.preview();
  assert.doesNotMatch(shown, /private-sentinel/);
  // Whatever a personal file alone says is named, not only what is known as a limit.
  assert.match(shown, /global.*append question ended with this file/);
  assert.match(shown, /repo.*review\.hints kept/);
  assert.match(shown, /global\[1\]\.profile\[1\] agents question/);
  assert.match(shown, /local.*concurrency question/);
  assert.match(shown, /repo\.profile\[1\] triageInbox\.cap question/);
  assert.match(shown, /parallel automatic/);
  for (const key of ['maxRounds', 'hardCap', 'timeout'])
    assert.ok(shown.includes('work.review.' + key + ' question'));
  assert.equal(box.preview(), shown);
  writeFileSync(local, 'private-sentinel: [broken');
  const broken = box.preview();
  assert.doesNotMatch(broken, /private-sentinel/);
  assert.match(broken, /local.*unreadable/);
  assert.equal(readFileSync(global, 'utf8'), original);
  assert.equal(readFileSync(local, 'utf8'), 'private-sentinel: [broken');
});

test('migration binds consent to answers, drained leases, observed relabelling, opt-outs and exact bytes', (t) => {
  const box = migration(t);
  const keep = {
    taskAllowance: 2,
    triageInbox: { cap: 3 },
    mergeDeps: { cap: 1 },
    work: {
      cap: 4,
      labels: { reviewing: false, repo: false },
      refine: { append: false }
    }
  };
  const original = JSON.stringify({
    ...keep,
    work: {
      ...keep.work,
      labels: { ...keep.work.labels, implementing: 'custom' },
      priorityLabels: ['P1'],
      review: { timeout: 2400 }
    }
  });
  writeFileSync(box.source, original);
  const records = join(box.repo, '.tituskirch-skills.records.json');
  const history =
    '{"featuresOffered":"0.31.0","syncTemplate":{"tag":"v1.0.0"}}';
  writeFileSync(records, history);
  const shown = box.preview();
  const answer = (rows: number[]) =>
    writeFileSync(
      box.answers,
      JSON.stringify(Object.fromEntries(rows.map((row) => [row, 'take'])))
    );
  answer(questions(shown));
  writeFileSync(box.candidate, JSON.stringify(keep));
  assert.match(box.submit('preview').stderr, /observe the relabelled tracker/);
  const evidence = {
    scope: 'private-sentinel',
    revision: 'v1',
    complete: true,
    mappings: {
      'work.labels.implementing': 'ai: implementing',
      'work.priorityLabels': ['urgent', 'high', 'medium', 'low']
    }
  };
  const observe = (changes: object = {}) =>
    writeFileSync(
      box.observations,
      JSON.stringify({ ...evidence, ...changes })
    );
  for (const bad of [{ complete: false }, { mappings: {} }]) {
    observe(bad);
    const held = box.submit('preview');
    assert.notEqual(held.status, 0);
    assert.doesNotMatch(held.stdout + held.stderr, /private-sentinel|Confirm:/);
  }
  observe();
  for (const changed of [
    { ...keep, taskAllowance: 3 },
    { ...keep, work: { ...keep.work, labels: {} } },
    {
      ...keep,
      work: { ...keep.work, refine: { append: false, replaceBody: true } }
    }
  ]) {
    writeFileSync(box.candidate, JSON.stringify(changed));
    assert.match(box.submit('preview').stderr, /changes decisions/);
  }
  const bytes = JSON.stringify(keep);
  writeFileSync(box.candidate, bytes);
  const plan = box.submit('preview');
  assert.equal(plan.status, 0, plan.stderr);
  const consent = token(plan.stdout);
  const lock = join(box.repo, '.git/tituskirch-skills/work/review/1.lock');
  mkdirSync(lock, { recursive: true });
  writeFileSync(join(lock, 'owner'), 'run=other-1\n');
  assert.match(box.submit('confirm', consent).stderr, /leases/);
  rmSync(lock, { recursive: true });
  observe({ revision: 'v2' });
  assert.notEqual(box.submit('confirm', consent).status, 0);
  observe();
  const confirmed = box.submit('confirm', consent);
  assert.equal(confirmed.status, 0, confirmed.stderr);
  assert.equal(readFileSync(box.source, 'utf8'), original);
  const receipt = /^Read-back: (\w+)$/m.exec(confirmed.stdout)![1]!;
  assert.notEqual(box.submit('read-back', receipt).status, 0);
  writeFileSync(box.source, bytes);
  for (let i = 0; i < 2; i++)
    assert.equal(box.submit('read-back', receipt).status, 0);
  assert.notEqual(box.submit('confirm', consent).status, 0);
  assert.equal(readFileSync(records, 'utf8'), history);
  writeFileSync(records, history + '\n');
  assert.notEqual(box.submit('read-back', receipt).status, 0);
});

test('mixed setup and resolver versions stop after preview, before conversion or migration', (t) => {
  const box = migration(t);
  const original = '{"work":false}';
  writeFileSync(box.source, original);
  writeFileSync(box.candidate, original);
  const consent = token(box.checked('plan', 'repo', 'yaml'));
  const migrationToken = token(box.submit('preview').stdout);
  box.env.TITUSKIRCH_SKILLS_UNATTENDED = '1';
  assert.match(box.run('apply', 'repo', 'yaml', consent).stderr, /operator/);
  box.env.TITUSKIRCH_SKILLS_UNATTENDED = '0';
  const resolver = readFileSync(box.resolver, 'utf8');
  writeFileSync(
    box.resolver,
    resolver.replace(
      /^# skill-capability: resolve-config .+$/m,
      '# skill-capability: resolve-config 99'
    )
  );
  assert.notEqual(box.run('apply', 'repo', 'yaml', consent).status, 0);
  const held = box.submit('confirm', migrationToken);
  assert.notEqual(held.status, 0);
  assert.match(held.stderr, /installation.*unchanged.*doctor/);
  assert.doesNotMatch(held.stdout, /Read-back:/);
  assert.equal(readFileSync(box.source, 'utf8'), original);
  assert.equal(existsSync(box.paths.repo + '.yaml'), false);
  assert.equal(existsSync(join(box.repo, '.git/tituskirch-skills')), false);
  writeFileSync(box.resolver, resolver);
  assert.equal(box.submit('confirm', migrationToken).status, 0);
});

test('a checkout without preferences previews like an empty document and rejects ambiguous JSON', (t) => {
  const box = migration(t);
  const clean = box.preview();
  // Exclusive creation also verifies that preview left the checkout empty.
  const file = openSync(box.source, 'wx');
  try {
    writeFileSync(file, '{}');
    assert.equal(box.preview(), clean);
    const duplicate = '{"taskAllowance":1,"taskAllowance":2}';
    assert.equal(writeSync(file, duplicate, 0), duplicate.length);
  } finally {
    closeSync(file);
  }
  assert.match(box.run('plan', 'repo', 'yaml').stderr, /duplicate/);
  const invalid = box.inspect('preview');
  assert.notEqual(invalid.status, 0);
  assert.doesNotMatch(invalid.stdout, /Confirm:/);
});

test('a stale or incomplete schema cannot silently approve an unsupported setting', (t) => {
  const box = fixture(t);
  const source = layerPaths(box).repo + '.json';
  writeFileSync(source, '{"taskAllowance":2}');
  const custom = join(box.xdg, 'schema.json');
  for (const constraint of [
    '{"properties":{"taskAllowance":{"$ref":"#/$defs/missing"}}}',
    '{"properties":{"taskAllowance":{"$ref":"external.json"}}}',
    '{"propertyNames":false}',
    '{"if":{"required":["taskAllowance"]},"then":false}'
  ]) {
    writeFileSync(custom, constraint);
    const result = spawnSync(
      'sh',
      [box.script, 'plan', 'repo', 'yaml', custom],
      {
        cwd: box.repo,
        encoding: 'utf8',
        env: box.env
      }
    );
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /fails the config schema/);
    assert.doesNotMatch(result.stdout, /Confirm:/);
  }
  assert.equal(readFileSync(source, 'utf8'), '{"taskAllowance":2}');
});

test('legacy YAML intervals, integration declines and authorization are distinct migration decisions', (t) => {
  const box = migration(t);
  const original =
    [
      'grillWith: null',
      'work:',
      '  diagnoseWith: false',
      '  refine:',
      '    replaceBody: false',
      'maintainRepo:',
      '  schedule:',
      '    merge-deps:',
      '      days: 15',
      '    triage-security:',
      '      days: 7',
      'profiles:',
      '  secret-profile-name:',
      '    work:',
      '      refine:',
      '        append: true'
    ].join('\n') + '\n';
  const file = box.paths.repo + '.yaml';
  writeFileSync(file, original);
  const report = box.preview();
  assert.match(report, /merge-deps question.*7 days/);
  assert.match(report, /triage-security question.*30 days/);
  assert.match(report, /profile.*append question .*set it separately/);
  assert.match(report, /work.diagnoseWith question.*diagnosingBugs/);
  assert.doesNotMatch(report, /secret-profile-name/);
  const candidate =
    [
      'grilling: false',
      'work:',
      '  diagnosingBugs: false',
      '  refine:',
      '    replaceBody: false',
      'maintainRepo:',
      '  schedule:',
      '    merge-deps: true',
      '    triage-security: true'
    ].join('\n') + '\n';
  writeFileSync(
    box.answers,
    JSON.stringify(
      Object.fromEntries(questions(report).map((row) => [row, 'take']))
    )
  );
  writeFileSync(box.candidate, candidate);
  const plan = box.submit('preview');
  assert.equal(plan.status, 0, plan.stderr);
  assert.match(plan.stdout, /^Confirm:/m);
  writeFileSync(
    box.candidate,
    candidate.replace('merge-deps: true', 'merge-deps: false')
  );
  assert.notEqual(box.submit('preview').status, 0);
  assert.equal(readFileSync(file, 'utf8'), original);
});

test('retiring offer history needs equal validated records and cannot retire the scaffold owner’s key', (t) => {
  const box = migration(t);
  const records = join(box.repo, '.tituskirch-skills.records.json');
  const current = {
    featuresOffered: '0.31.0',
    syncTemplate: { tag: 'v1.0.0' }
  };
  const doc = (featuresOffered: string) => JSON.stringify({ featuresOffered });
  writeFileSync(box.source, doc('0.31.0'));
  writeFileSync(box.candidate, '{}');
  assert.notEqual(box.submit('preview').status, 0);
  writeFileSync(records, doc('0.17.0'));
  assert.notEqual(box.submit('preview').status, 0);
  writeFileSync(records, doc('invalid'));
  writeFileSync(box.source, doc('invalid'));
  assert.notEqual(box.submit('preview').status, 0);
  writeFileSync(records, JSON.stringify(current));
  writeFileSync(box.source, JSON.stringify(current));
  assert.match(box.preview(), /syncTemplate kept its owner moves it/);
  assert.notEqual(box.submit('preview').status, 0);
  // Equal copies are confirmed by an operator, so an unattended run leaves the key alone.
  writeFileSync(box.source, doc('0.31.0'));
  assert.match(box.submit('preview').stderr, /changes decisions/);
  const row = rowOf(box.preview(), 'featuresOffered');
  writeFileSync(box.answers, JSON.stringify({ [row]: 'take' }));
  const consent = token(box.submit('preview').stdout);
  // After the owner wrote the destination, another client edited the source.
  writeFileSync(box.source, doc('0.32.0'));
  assert.notEqual(box.submit('confirm', consent).status, 0);
  assert.doesNotMatch(box.submit('preview').stdout, /Confirm:/);
  assert.equal(readFileSync(box.source, 'utf8'), doc('0.32.0'));
  assert.equal(readFileSync(records, 'utf8'), JSON.stringify(current));
});
