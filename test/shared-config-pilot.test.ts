import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import {
  ROOT,
  bindRuntime,
  copyStandalone,
  pathWithoutJq,
  sandbox
} from './helpers.ts';
import { discoverSkills, paths } from '../scripts/gen-skills.ts';

const providerName = 'tituskirch-core';
const generator = join(ROOT, 'scripts', 'gen-skills.ts');
const catalog = discoverSkills(paths(ROOT));
const consumers = [
  { name: 'atomic-commit', key: 'commit', fields: '"$lang" "$scopes"' },
  { name: 'issue', key: 'issue', fields: '"$tracker" "$template" "$engine"' },
  { name: 'write-docs', key: 'docs', fields: '"$lang" "$locales"' }
] as const;

type Box = ReturnType<typeof sandbox>;
type ReadOptions = { env?: Record<string, string>; scopes?: string[] };

function exportPilot(output: string, env = process.env) {
  const run = spawnSync(
    process.execPath,
    [generator, '--shared-config', output],
    {
      encoding: 'utf8',
      env
    }
  );
  assert.equal(run.status, 0, run.stderr);
}

function recipe(skill: string, marker: string) {
  const reference = readFileSync(join(skill, 'REFERENCE.md'), 'utf8');
  const body = [...reference.matchAll(/^```(?:sh|bash)\n([\s\S]*?)^```/gm)]
    .map((match) => match[1] ?? '')
    .find((body) => body.includes(marker));
  assert.ok(body, `${skill} has no recipe containing ${marker}`);
  return body;
}

function command(box: Box, skill: string, after: string, options: ReadOptions) {
  const { env = {}, scopes = [] } = options;
  // Fill the registry scope arguments where the installed recipe directs the caller to.
  const scopeEnv = Object.fromEntries(
    scopes.map((value, i) => [`SCOPE_${i}`, value])
  );
  const scopeArgs = scopes.map((_, i) => ` --scope "$SCOPE_${i}"`).join('');
  const read = recipe(skill, '/absolute/path/to/this/skill')
    .replace('skill=/absolute/path/to/this/skill', 'skill=$1')
    .replace('"$skill" "$@"', `"$skill"${scopeArgs} "$@"`)
    .replace('section.key', 'work.concurrency');
  return {
    args: ['-c', `${read}\n${after}`, 'config recipe', skill],
    options: {
      cwd: box.repo,
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH,
        HOME: dirname(box.xdg),
        XDG_CONFIG_HOME: box.xdg,
        ...scopeEnv,
        ...env
      }
    }
  } as const;
}

function readConfig(
  box: Box,
  skill: string,
  after: string,
  options: ReadOptions = {}
) {
  const cmd = command(box, skill, after, options);
  const { status, stdout, stderr } = spawnSync('sh', cmd.args, cmd.options);
  return { status, stdout, stderr };
}

test('a PR head can export and use the shared core with the candidate event', (t) => {
  const box = sandbox('with-profiles.json', 'work/issue');
  t.after(box.cleanup);
  const output = join(dirname(box.xdg), 'pilot');
  const head = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: ROOT,
    encoding: 'utf8'
  }).trim();
  const eventPath = join(dirname(box.xdg), 'pull-request.json');
  writeFileSync(
    eventPath,
    JSON.stringify({
      pull_request: {
        base: { ref: 'dev', sha: 'b'.repeat(40) },
        head: { sha: head }
      }
    })
  );
  const candidate = 'c'.repeat(40);
  assert.notEqual(head, candidate);
  exportPilot(output, {
    ...process.env,
    GITHUB_ACTIONS: 'true',
    GITHUB_EVENT_NAME: 'pull_request',
    GITHUB_EVENT_PATH: eventPath,
    GITHUB_SHA: candidate
  });
  const skill = join(output, 'issue');
  assert.ok(existsSync(join(output, providerName, 'capabilities.tsv')));
  assert.ok(!existsSync(join(skill, 'templates', 'resolve-config.sh')));
  const probe = 'printf "%s\\n" "$resolved" "$attended"';
  const baseline = readConfig(box, box.skill, probe);
  assert.equal(baseline.status, 0, baseline.stderr);
  assert.deepEqual(readConfig(box, skill, probe), baseline);
});

const configFile = '.tituskirch-skills.yaml';
const localFile = '.tituskirch-skills.local.json';
const configured = `language: de
work:
  concurrency: 3
  priorityLabels: []
commit:
  scopes: false
  scopeVocab: [api, web app]
issue:
  tracker: local
  github:
    template: legacy.md
docs:
  preset: cli
profiles:
  batch:
    docs:
      preset: infra
      locales: [fr]
    issue:
      template: null
    grilling: false
  disabled:
    commit: false
    issue: false
    docs: false
`;

function layers(box: Box) {
  const global = join(box.xdg, 'tituskirch-skills');
  mkdirSync(global, { recursive: true });
  writeFileSync(
    join(global, 'config.json'),
    '{"work":{"concurrency":2},"attended":true}'
  );
  writeFileSync(join(box.repo, configFile), configured);
  writeFileSync(
    join(box.repo, localFile),
    JSON.stringify({
      work: { concurrency: 5 },
      defaultProfile: 'batch',
      profiles: { batch: { attended: false, work: { concurrency: 7 } } }
    })
  );
}

function decisions(skill: string, consumer: (typeof consumers)[number]) {
  const settings = recipe(skill, '# $resolved comes from the resolver');
  const interview =
    consumer.key === 'issue' ? recipe(skill, 'and .grilling != false') : '';
  return `${settings}\n${interview}\nprintf '<%s>\\n' "$value" "$attended" ${consumer.fields}`;
}

function install(source: string, target: string, linked: boolean) {
  if (!linked) {
    cpSync(source, target, { recursive: true });
  } else if (!existsSync(join(source, 'evals'))) {
    symlinkSync(source, target, 'dir');
  } else {
    mkdirSync(target);
    for (const entry of readdirSync(source).filter(
      (entry) => entry !== 'evals'
    ))
      symlinkSync(join(source, entry), join(target, entry));
  }
}

for (const layout of ['individual copy', 'full copy', 'full link']) {
  test(`the original consumers validate the core and roll back with ${layout} installs`, (t) => {
    const box = sandbox(null);
    t.after(box.cleanup);
    layers(box);
    const base = dirname(box.xdg);
    const output = join(base, 'pilot');
    exportPilot(output);
    const linked = layout === 'full link';
    const full = layout !== 'individual copy';
    const installed = join(box.repo, '.agents', 'skills');
    mkdirSync(installed, { recursive: true });
    const registry = join(base, 'user', '.agents', 'skills');
    mkdirSync(registry, { recursive: true });
    if (full) {
      for (const skill of catalog.filter(
        (s) => !consumers.some((c) => c.name === s.name)
      ))
        install(
          join(ROOT, 'skills', skill.path),
          join(installed, skill.name),
          linked
        );
      for (const { name } of consumers)
        install(join(output, name), join(installed, name), linked);
    }
    const originalCore = join(output, providerName);
    const installedCore = join(
      full && !linked ? installed : registry,
      providerName
    );
    const scopes = full && !linked ? [] : [registry];
    const args = { scopes };

    for (const consumer of consumers) {
      const source = catalog.find((skill) => skill.name === consumer.name);
      assert.ok(source);
      const standalone = join(ROOT, 'skills', source.path);
      const pilot = join(installed, consumer.name);
      const declaration = join(pilot, 'dependencies.tsv');
      if (!full) install(join(output, consumer.name), pilot, linked);
      const version = consumer.key === 'issue' ? 2 : 1;
      assert.ok(
        readFileSync(declaration, 'utf8')
          .split('\n')
          .includes(`core\tresolve-config\t${version}\tshared\ttituskirch-core`)
      );
      assert.ok(!existsSync(join(pilot, 'templates/resolve-config.sh')));
      const probe = decisions(pilot, consumer);
      const missing = readConfig(box, pilot, probe, args);
      assert.equal(missing.status, 1, missing.stderr);
      assert.equal(missing.stdout, '');
      assert.match(
        missing.stderr,
        new RegExp(
          `resolve-config.*interface ${version}.*provider is missing.*standalone`
        )
      );

      mkdirSync(installedCore);
      cpSync(
        join(originalCore, 'capabilities.tsv'),
        join(installedCore, 'capabilities.tsv')
      );
      const entry = join(installedCore, 'resolve-config.sh');
      const oldVersion = version === 2 ? 1 : 2;
      writeFileSync(
        entry,
        `#!/bin/sh\n# skill-capability: resolve-config ${oldVersion}\nprintf "provider executed\\n"\n`
      );
      const incompatible = readConfig(box, pilot, probe, args);
      assert.equal(incompatible.status, 1, incompatible.stderr);
      assert.equal(incompatible.stdout, '');
      assert.match(
        incompatible.stderr,
        new RegExp(
          `resolve-config.*interface ${version}.*observed ${oldVersion}.*standalone`
        )
      );
      rmSync(installedCore, { recursive: true });

      install(originalCore, installedCore, linked);
      const expected = readConfig(
        box,
        standalone,
        decisions(standalone, consumer)
      );
      assert.deepEqual(expected, {
        status: 0,
        stderr: '',
        stdout:
          '<7>\n<false>\n' +
          {
            commit: '<de>\n<false>\n',
            issue: '<local>\n<>\n<>\n',
            docs: '<de>\n<fr>\n'
          }[consumer.key]
      });
      assert.deepEqual(readConfig(box, pilot, probe, args), expected);

      if (layout === 'individual copy') {
        for (const profile of ['disabled', 'typo', 'ci']) {
          const env: Record<string, string> =
            profile === 'ci'
              ? { CI: 'true' }
              : { TITUSKIRCH_SKILLS_PROFILE: profile };
          const baseline = readConfig(
            box,
            standalone,
            decisions(standalone, consumer),
            { env }
          );
          assert.deepEqual(
            readConfig(box, pilot, probe, { scopes, env }),
            baseline
          );
          if (profile === 'disabled') {
            assert.equal(
              baseline.stdout,
              `${consumer.name} is disabled by ${consumer.key}: false.\n`
            );
          } else if (profile === 'typo') {
            assert.equal(baseline.status, 11);
            assert.equal(baseline.stdout, '');
            assert.match(baseline.stderr, /names no profile 'typo'/);
          } else {
            assert.match(baseline.stdout, /^<5>\n<true>\n/);
            if (consumer.key === 'issue')
              assert.match(baseline.stdout, /<legacy\.md>\n<grilling>\n$/);
            if (consumer.key === 'docs')
              assert.equal(baseline.stdout, '<5>\n<true>\n<de>\n<>\n');
            assert.match(baseline.stderr, /no profile named 'ci'/);
          }
        }
      }

      rmSync(installedCore, { recursive: true });
      rmSync(pilot, { recursive: true });
      install(standalone, pilot, linked);
      assert.doesNotMatch(readFileSync(declaration, 'utf8'), /\tshared\t/);
      assert.deepEqual(
        readConfig(box, pilot, decisions(pilot, consumer)),
        expected
      );
      assert.equal(
        readFileSync(join(box.repo, configFile), 'utf8'),
        configured
      );
      // The next individual installation starts with no other pilot consumer present.
      if (!full) rmSync(pilot, { recursive: true });
    }
  });
}

test('triage-security reads attendance through the shared resolver without installing issue', (t) => {
  const box = sandbox(null, 'repo/triage-security');
  t.after(box.cleanup);
  layers(box);
  const output = join(dirname(box.xdg), 'pilot');
  exportPilot(output);
  const shared = join(output, 'triage-security');
  rmSync(join(output, 'issue'), { recursive: true });
  const probe = 'printf "%s" "$attended"';
  const expected = readConfig(box, box.skill, probe);
  assert.deepEqual(expected, { status: 0, stdout: 'false', stderr: '' });
  assert.deepEqual(readConfig(box, shared, probe), expected);
  assert.ok(!existsSync(join(shared, 'templates/resolve-config.sh')));
});

test('the installed recipes keep resolver modes, provenance and read failures', (t) => {
  const box = sandbox(null, 'work/issue');
  t.after(box.cleanup);
  const output = join(dirname(box.xdg), 'pilot');
  exportPilot(output);
  const shared = join(output, 'issue');
  const standalone = 'sh "$skill/templates/resolve-config.sh"';
  const compare = (probe: string) => {
    const baseline = readConfig(
      box,
      box.skill,
      probe.replaceAll('read_config', standalone)
    );
    assert.deepEqual(readConfig(box, shared, probe), baseline);
    return baseline;
  };
  assert.deepEqual(compare('printf "%s\\n" "$resolved" "$value" "$attended"'), {
    status: 0,
    stdout: '{}\nthe default\ntrue\n',
    stderr: ''
  });
  layers(box);
  const detailed = compare('read_config --with-provenance --repo "$PWD"');
  assert.equal(detailed.status, 0, detailed.stderr);
  const trace = JSON.parse(detailed.stdout);
  assert.equal(trace.selectedBy, 'local');
  assert.deepEqual(
    trace.keys.find(
      ({ path }: { path: string[] }) => path.join('.') === 'work.concurrency'
    ),
    {
      path: ['work', 'concurrency'],
      layer: 'local',
      profile: 'batch'
    }
  );
  assert.equal(trace.config.commit.scopes, false);
  assert.equal(trace.config.issue.template, null);
  assert.equal(trace.config.docs.url, undefined);
  assert.equal(compare('read_config --explain').status, 0);
  assert.equal(
    compare('read_config --document .tituskirch-skills.yaml').status,
    0
  );
  assert.equal(
    compare('read_config --get commit.scopes --default auto').stdout,
    'false\n'
  );
  assert.equal(
    compare('read_config --get issue.template --default fallback').stdout,
    'fallback\n'
  );
  assert.equal(
    compare('read_config --get docs.url --default https://docs.example.com/')
      .stdout,
    'https://docs.example.com/\n'
  );
  assert.deepEqual(compare('read_config --get commit.scopeVocab'), {
    status: 0,
    stdout: 'api\nweb app\n',
    stderr: ''
  });
  assert.deepEqual(
    compare('read_config --get work.priorityLabels --default auto'),
    {
      status: 0,
      stdout: '',
      stderr: ''
    }
  );
  for (const args of [
    '--get',
    '--get work.branch --default',
    '--default x',
    '--gett work.branch',
    '--explain --get work.branch'
  ]) {
    const invalid = compare(`read_config ${args}`);
    assert.equal(invalid.status, 2, args);
    assert.equal(invalid.stdout, '', args);
    assert.match(invalid.stderr, /resolve-config: .*\nusage: /, args);
  }

  writeFileSync(join(box.repo, localFile), '{"issue":false}');
  const privateOverride = compare('printf "decision reached\\n"');
  assert.equal(privateOverride.status, 13);
  assert.equal(privateOverride.stdout, '');
  assert.match(privateOverride.stderr, /local config .* may not set issue/);
});

test('the installed shared recipe preserves resolver results without jq', (t) => {
  const box = sandbox(null, 'work/issue');
  t.after(box.cleanup);
  const output = join(dirname(box.xdg), 'pilot');
  exportPilot(output);
  const shared = join(output, 'issue');
  const configuredRepo = join(dirname(box.repo), 'configured');
  mkdirSync(configuredRepo);
  writeFileSync(join(configuredRepo, configFile), configured);
  const options = {
    env: { PATH: pathWithoutJq(box), CONFIGURED_REPO: configuredRepo }
  };
  const compare = (args: string) => {
    const baseline = readConfig(
      box,
      box.skill,
      `sh "$skill/templates/resolve-config.sh" ${args}`,
      options
    );
    assert.deepEqual(
      readConfig(box, shared, `read_config ${args}`, options),
      baseline,
      args
    );
    return baseline;
  };

  assert.deepEqual(compare(''), { status: 0, stdout: '', stderr: '' });
  assert.deepEqual(compare('--get work.branch --default worktree'), {
    status: 0,
    stdout: 'worktree\n',
    stderr: ''
  });

  // Keep the recipe's initial reads config-free so each explicit CLI mode runs.
  for (const mode of ['', '--explain', '--get verify', '--attended']) {
    const missing = compare(`--repo "$CONFIGURED_REPO" ${mode}`);
    assert.equal(missing.status, 10, mode);
    assert.equal(missing.stdout, '', mode);
    assert.match(missing.stderr, /jq is not installed/, mode);
  }
  writeFileSync(join(box.repo, configFile), configured);
  assert.equal(compare('').status, 10);
});

test('local holds bind both helpers only when implement-issue is installed', (t) => {
  const box = sandbox(null, 'work/issue');
  t.after(box.cleanup);
  const output = join(dirname(box.xdg), 'pilot');
  exportPilot(output);
  const probe =
    'sh "$skill/templates/check-dependencies.sh" "$skill" --optional implement-issue';

  for (const skill of [box.skill, join(output, 'issue')]) {
    const worker = join(dirname(skill), 'implement-issue');
    const missing = readConfig(box, skill, probe);
    assert.equal(missing.status, 1, missing.stderr);
    assert.equal(missing.stdout, '');
    assert.match(
      missing.stderr,
      /issue -> implement-issue.*provider is missing/
    );

    copyStandalone('work/implement-issue', worker);
    const available = readConfig(box, skill, probe);
    assert.equal(available.status, 0, available.stderr);
    for (const name of ['worklock.sh', 'work-loop.sh']) {
      assert.ok(
        available.stdout.includes(
          `standalone\t${name.replace(/\.sh$/, '')}\t${join(worker, 'templates', name)}\t`
        ),
        `the installed provider bound ${name}`
      );
    }
  }
});

test('the exported config pilot and a shared worker can use the same installed core', (t) => {
  const box = sandbox(null);
  t.after(box.cleanup);
  const output = join(dirname(box.xdg), 'pilot');
  exportPilot(output);
  const registry = join(dirname(box.xdg), 'other');
  mkdirSync(registry);
  const worker = join(registry, 'implement-issue');
  const standalone = join(dirname(box.xdg), 'standalone-worker');
  copyStandalone('work/implement-issue', standalone);
  const shared = join(ROOT, 'skills/work/implement-issue');
  install(shared, worker, false);
  const preflight = () =>
    readConfig(
      box,
      join(output, 'issue'),
      'check_config_dependencies --optional implement-issue',
      { scopes: [registry] }
    );
  const before = preflight();
  assert.equal(before.status, 0, before.stderr);
  assert.match(
    before.stdout,
    /shared\twork-loop\t.*tituskirch-core\/work-loop\.sh/
  );
  const { TITUSKIRCH_RUNTIME_BINDINGS: bindings } = bindRuntime(worker, [
    output
  ]);
  assert.deepEqual(
    bindings
      .split('\n')
      .filter((row) => row.startsWith('shared\tresolve-config\t'))
      .map((row) => row.split('\t')[2]),
    [join(output, providerName, 'resolve-config.sh')]
  );

  const checker = 'templates/check-dependencies.sh';
  cpSync(join(standalone, checker), join(worker, checker));
  const incompatible = preflight();
  assert.equal(incompatible.status, 1, incompatible.stderr);
  assert.match(
    incompatible.stderr,
    /implement-issue: incompatible shared dependency checker/
  );

  cpSync(join(shared, checker), join(worker, checker));
  const resolver = 'templates/resolve-config.sh';
  cpSync(join(standalone, resolver), join(worker, resolver));
  const mixed = preflight();
  assert.equal(mixed.status, 1, mixed.stderr);
  assert.match(
    mixed.stderr,
    /implement-issue -> resolve-config.*shared helper entry is missing or incompatible/
  );
});

test('a shared consumer detects a changed binding and competing providers', (t) => {
  const box = sandbox(null, 'work/issue');
  t.after(box.cleanup);
  const output = join(dirname(box.xdg), 'pilot');
  exportPilot(output);
  const skill = join(output, 'issue');
  const provider = join(output, providerName);
  const extraScope = join(dirname(box.xdg), 'other');
  mkdirSync(extraScope);
  const extra = join(extraScope, providerName);
  const probe = 'read_config --attended';
  symlinkSync(provider, extra, 'dir');
  assert.equal(
    readConfig(box, skill, probe, { scopes: [extraScope] }).stdout,
    'true\n'
  );
  rmSync(extra);
  cpSync(provider, extra, { recursive: true });
  const competing = readConfig(box, skill, probe, { scopes: [extraScope] });
  assert.equal(competing.status, 1);
  assert.equal(competing.stdout, '');
  assert.match(competing.stderr, /ambiguous installation/);

  const entry = join(provider, 'resolve-config.sh');
  const changed = readConfig(
    box,
    skill,
    `printf '\\n# changed\\n' >> "$ENTRY"\n${probe}`,
    {
      env: { ENTRY: entry }
    }
  );
  assert.equal(changed.status, 1);
  assert.equal(changed.stdout, '');
  assert.match(changed.stderr, /a validated provider changed during the run/);
  renameSync(entry, `${entry}.old`);
  const incomplete = readConfig(box, skill, probe);
  assert.equal(incomplete.status, 1);
  assert.equal(incomplete.stdout, '');
  assert.match(incomplete.stderr, /capability entry is missing/);
});

test('concurrent consumers resolve only the repository and profile of their invocation', async (t) => {
  const a = sandbox(null, 'repo/atomic-commit');
  const b = sandbox(null, 'docs/write-docs');
  t.after(() => {
    a.cleanup();
    b.cleanup();
  });
  const output = join(dirname(a.xdg), 'pilot');
  exportPilot(output);
  writeFileSync(
    join(a.repo, configFile),
    'profiles:\n  a:\n    commit:\n      language: de\n'
  );
  writeFileSync(
    join(b.repo, configFile),
    'profiles:\n  b:\n    docs:\n      language: en\n'
  );
  const run = (box: Box, name: string, profile: string) =>
    new Promise<string>((resolve, reject) => {
      const cmd = command(box, join(output, name), 'printf "%s" "$resolved"', {
        env: { TITUSKIRCH_SKILLS_PROFILE: profile }
      });
      const child = spawn('sh', cmd.args, cmd.options);
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (data) => {
        stdout += data;
      });
      child.stderr.on('data', (data) => {
        stderr += data;
      });
      child.on('error', reject);
      child.on('close', (status) => {
        if (status === 0) resolve(stdout);
        else reject(new Error(stderr));
      });
    });
  const [commit, docs] = await Promise.all([
    run(a, 'atomic-commit', 'a'),
    run(b, 'write-docs', 'b')
  ]);
  assert.deepEqual(JSON.parse(commit), { commit: { language: 'de' } });
  assert.deepEqual(JSON.parse(docs), { docs: { language: 'en' } });
});
