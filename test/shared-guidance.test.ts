import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import {
  discoverSkills,
  instructionMirrors,
  paths
} from '../scripts/gen-skills.ts';
import { configConsumers } from '../scripts/shared-config-pilot.ts';
import { exportSharedGuidance } from '../scripts/shared-guidance.ts';
import { ROOT, landRegistry, sandbox } from './helpers.ts';

const mirrors = instructionMirrors(paths(ROOT));
function canonical(section: string) {
  const match = mirrors.find(({ end }) => end === `</skills-${section}>`);
  assert.ok(match, section);
  return match.body + '\n';
}

// Generate the suite once. Tests that damage an installation only affect their own copy.
const template = sandbox(null);
after(template.cleanup);
const preview = join(dirname(template.xdg), 'preview');
function exportGuidance(output: string) {
  if (!existsSync(preview)) {
    const generated = spawnSync(
      process.execPath,
      [join(ROOT, 'scripts/gen-skills.ts'), '--shared-guidance', preview],
      { encoding: 'utf8' }
    );
    assert.equal(generated.status, 0, generated.stderr);
  }
  cpSync(preview, output, { recursive: true });
}

test('the inactive shared export exposes each guidance family by name', (t) => {
  const box = sandbox(null);
  t.after(box.cleanup);
  const output = join(dirname(box.xdg), 'guidance');
  exportGuidance(output);
  const core = join(output, 'tituskirch-skills-core');
  const baseline = join(ROOT, 'cores/tituskirch-skills-core');
  for (const helper of [
    'resolve-config.sh',
    'work-loop.sh',
    'worklock.sh',
    'verify-run.sh'
  ])
    assert.deepEqual(
      readFileSync(join(core, helper)),
      readFileSync(join(baseline, helper))
    );
  assert.ok(
    readFileSync(join(core, 'capabilities.tsv'), 'utf8').startsWith(
      readFileSync(join(baseline, 'capabilities.tsv'), 'utf8')
    )
  );
  for (const section of [
    'config',
    'delivery',
    'authority',
    'authority-reduced',
    'verify',
    'verify-isolated',
    'worklock',
    'plan',
    'tldr',
    'forge',
    'decision',
    'result',
    'result-review'
  ]) {
    const read = spawnSync('sh', [join(core, 'read-guidance.sh'), section], {
      encoding: 'utf8'
    });
    assert.equal(read.status, 0, read.stderr);
    assert.equal(read.stdout, canonical(section), section);
    assert.ok(!read.stdout.includes('<skills-'), section);
  }
  const standalone = readFileSync(
    join(ROOT, 'skills/work/implement-issue/REFERENCE.md'),
    'utf8'
  );
  const reference = join(output, 'implement-issue', 'REFERENCE.md');
  assert.match(standalone, /<skills-authority>/);
  const shared = readFileSync(reference, 'utf8');
  assert.doesNotMatch(shared, /<skills-authority>/);
  assert.match(shared, /read_guidance authority`/);
  const queue = join(output, 'refine-issue-queue');
  const queueEntry = readFileSync(join(queue, 'SKILL.md'), 'utf8');
  const queueRecipe = readFileSync(
    join(queue, 'templates/shared-guidance.md'),
    'utf8'
  );
  assert.match(queueEntry, /TITUSKIRCH_SKILLS_UNATTENDED=1/);
  assert.match(queueEntry, /templates\/shared-guidance\.md#unattended-runs/);
  assert.match(queueRecipe, /## Unattended runs/);
  assert.match(queueRecipe, /\]\(opencode-agent\.md\)/);
  assert.doesNotMatch(queueRecipe, /TITUSKIRCH_SKILLS_PROFILE/);
});

function runRecipe(
  box: ReturnType<typeof sandbox>,
  skill: string,
  coreScope: string | null,
  command: string,
  ...args: string[]
) {
  const recipe = readFileSync(
    join(skill, 'templates/shared-guidance.md'),
    'utf8'
  );
  const code = /^\x60{3}sh\n([\s\S]*?)^\x60{3}/m.exec(recipe)?.[1];
  assert.ok(code);
  const setup = code.replace(
    'skill=/absolute/path/to/this/skill',
    'skill=$1\nscope=$2'
  );
  const script = join(mkdtempSync(join(dirname(box.xdg), 'recipe-')), 'run.sh');
  const scopedSetup =
    coreScope === null
      ? 'unset TITUSKIRCH_RUNTIME_SCOPES TITUSKIRCH_RUNTIME_BINDINGS\n' + setup
      : setup.replace('"$skill" "$@"', '"$skill" --scope "$scope" "$@"');
  writeFileSync(script, `${scopedSetup}\n${command}\n`, {
    flag: 'wx',
    mode: 0o600
  });
  return spawnSync('sh', [script, skill, coreScope ?? '', ...args], {
    cwd: box.repo,
    encoding: 'utf8',
    env: { ...process.env, HOME: dirname(box.xdg), XDG_CONFIG_HOME: box.xdg }
  });
}

for (const layout of ['copy', 'folder link', 'entry links'] as const) {
  test(`shared guidance checks version, isolation and rollback with ${layout} installs`, (t) => {
    const box = sandbox(null, 'work/issue');
    t.after(box.cleanup);
    const output = join(dirname(box.xdg), 'guidance');
    exportGuidance(output);
    const projectScope = join(box.repo, '.agents/skills');
    const userScope = join(dirname(box.xdg), 'user $scope/.agents/skills');
    mkdirSync(projectScope, { recursive: true });
    mkdirSync(userScope, { recursive: true });
    const installed = join(projectScope, 'issue');
    const source = join(output, 'issue');
    if (layout === 'copy') cpSync(source, installed, { recursive: true });
    else if (layout === 'folder link') symlinkSync(source, installed, 'dir');
    else {
      mkdirSync(installed);
      for (const name of readdirSync(source).filter((name) => name !== 'evals'))
        symlinkSync(join(source, name), join(installed, name));
    }
    const core = join(output, 'tituskirch-skills-core');
    const activeCore = join(userScope, 'tituskirch-skills-core');
    const plan = 'read_guidance forge && printf "%s\\n" reached';
    const missing = runRecipe(box, installed, userScope, plan);
    assert.equal(missing.status, 1, missing.stderr);
    assert.match(missing.stderr, /provider is missing.*standalone/);
    assert.equal(missing.stdout, '');

    if (layout === 'copy') cpSync(core, activeCore, { recursive: true });
    else if (layout === 'folder link') symlinkSync(core, activeCore, 'dir');
    else {
      mkdirSync(activeCore);
      for (const name of readdirSync(core))
        symlinkSync(join(core, name), join(activeCore, name));
    }

    const config = join(box.repo, '.tituskirch-skills.json');
    writeFileSync(config, '{"issue":false}\n');
    landRegistry(box.repo);
    const standalone = spawnSync('sh', [box.resolver, '--get', 'issue'], {
      cwd: box.repo,
      encoding: 'utf8',
      env: { ...process.env, XDG_CONFIG_HOME: box.xdg }
    });
    const optOut = runRecipe(
      box,
      installed,
      userScope,
      'read_config --get issue'
    );
    assert.equal(standalone.status, 0, standalone.stderr);
    assert.equal(optOut.status, 0, optOut.stderr);
    assert.equal(optOut.stdout, standalone.stdout);
    assert.equal(optOut.stdout, 'false\n');

    const expected = runRecipe(box, installed, userScope, plan);
    assert.equal(expected.status, 0, expected.stderr);
    assert.equal(expected.stdout, canonical('forge') + 'reached\n');

    if (layout === 'copy') {
      const declaration = readFileSync(
        join(installed, 'dependencies.tsv'),
        'utf8'
      );
      const key = /^core\t(guidance-authority(?:-reduced)?)\t/m.exec(
        declaration
      )?.[1];
      assert.ok(key);
      const section = join(
        activeCore,
        'guidance',
        key.slice('guidance-'.length) + '.md'
      );
      const body = readFileSync(section, 'utf8');
      renameSync(section, section + '.old');
      const incomplete = runRecipe(box, installed, userScope, plan);
      assert.equal(incomplete.status, 1, incomplete.stderr);
      assert.match(
        incomplete.stderr,
        /guidance-authority.*capability entry is missing/
      );
      assert.equal(incomplete.stdout, '');
      renameSync(section + '.old', section);
      const badVersion = body.replace(
        /^# skill-capability: (.*) 1$/m,
        '# skill-capability: $1 2'
      );
      writeFileSync(section, badVersion);
      const rejected = runRecipe(box, installed, userScope, plan);
      assert.equal(rejected.status, 1, rejected.stderr);
      assert.match(rejected.stderr, /requires guidance-authority.*observed 2/);
      assert.equal(rejected.stdout, '');
      writeFileSync(section, body);
      const changed = runRecipe(
        box,
        installed,
        userScope,
        'printf \'\\nchanged\\n\' >> "$3"\n' + plan,
        section
      );
      assert.equal(changed.status, 1, changed.stderr);
      assert.match(
        changed.stderr,
        /a validated provider changed during the run/
      );
      assert.equal(changed.stdout, '');
      writeFileSync(section, body);
      const reference = join(installed, 'REFERENCE.md');
      cpSync(join(ROOT, 'skills/work/issue/REFERENCE.md'), reference);
      const mixed = runRecipe(box, installed, userScope, plan);
      assert.equal(mixed.status, 1, mixed.stderr);
      assert.match(mixed.stderr, /mixed guidance installation/);
      assert.equal(mixed.stdout, '');
    }

    rmSync(installed, { recursive: true });
    rmSync(activeCore, { recursive: true });
    cpSync(join(ROOT, 'skills/work/issue'), installed, { recursive: true });
    const rolledBack = spawnSync(
      'sh',
      [join(installed, 'templates/resolve-config.sh'), '--get', 'issue'],
      {
        cwd: box.repo,
        encoding: 'utf8',
        env: { ...process.env, XDG_CONFIG_HOME: box.xdg }
      }
    );
    assert.equal(rolledBack.status, 0, rolledBack.stderr);
    assert.equal(rolledBack.stdout, 'false\n');
    assert.equal(readFileSync(config, 'utf8'), '{"issue":false}\n');
  });
}

test('a shared triage queue binds its own manifest and both required units', (t) => {
  const box = sandbox(null);
  t.after(box.cleanup);
  const scope = join(dirname(box.xdg), 'guidance');
  exportGuidance(scope);
  const queue = join(scope, 'triage-issue-queue');
  const result = spawnSync(
    'sh',
    [join(queue, 'templates/check-dependencies.sh'), queue],
    { encoding: 'utf8' }
  );
  assert.equal(result.status, 0, result.stderr);
  const files = result.stdout.split('\n').map((line) => line.split('\t')[2]);
  for (const name of ['triage-issue-queue', 'triage-issue', 'implement-issue'])
    assert.ok(files.includes(join(scope, name, 'dependencies.tsv')), name);
});

test('a fresh dependency plan cannot rebind the shared resolver mid-run', (t) => {
  const box = sandbox(null);
  t.after(box.cleanup);
  const scope = join(dirname(box.xdg), 'guidance');
  exportGuidance(scope);
  const result = runRecipe(
    box,
    join(scope, 'issue'),
    null,
    String.raw`
      printf '\n# updated\n' >> "$3" || exit
      bindings=$(sh "$skill/templates/check-dependencies.sh" "$skill") || exit
      read_config --get issue && touch used-resolver
    `,
    join(scope, 'tituskirch-skills-core/resolve-config.sh')
  );
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /a validated provider changed during the run/);
  assert.equal(result.stdout, '');
  assert.ok(!existsSync(join(box.repo, 'used-resolver')));
});

test('a queue validates the required worker’s exceptional sections before claiming', (t) => {
  const box = sandbox(null);
  t.after(box.cleanup);
  const scope = join(dirname(box.xdg), 'guidance');
  exportGuidance(scope);
  const queue = join(scope, 'refine-issue-queue');
  const result = join(scope, 'tituskirch-skills-core/guidance/result.md');
  const body = readFileSync(result, 'utf8');
  const claim = 'touch claim-marker';

  writeFileSync(result, body + '\nChanged result rule.\n');
  const incomplete = runRecipe(box, queue, scope, claim);
  assert.equal(incomplete.status, 1, incomplete.stderr);
  assert.match(incomplete.stderr, /missing or mixed payload: result\.md/);
  assert.ok(!existsSync(join(box.repo, 'claim-marker')));

  writeFileSync(result, body);
  const valid = runRecipe(
    box,
    queue,
    scope,
    `
    TITUSKIRCH_RUNTIME_SCOPES=$scope
    export TITUSKIRCH_RUNTIME_SCOPES
    TITUSKIRCH_RUNTIME_BINDINGS=$(sh "$skill/templates/resolve-config.sh" --bind) || exit
    export TITUSKIRCH_RUNTIME_BINDINGS
    sh "$skill/templates/resolve-config.sh" --get work.branch --default worktree &&
    ${claim}
  `
  );
  assert.equal(valid.status, 0, valid.stderr);
  assert.equal(valid.stdout, 'worktree\n');
  assert.ok(existsSync(join(box.repo, 'claim-marker')));
});

test('an interrupted checker update stops both the preview queue and its required reviewer', (t) => {
  const box = sandbox(null);
  t.after(box.cleanup);
  const scope = join(dirname(box.xdg), 'guidance');
  exportGuidance(scope);
  const queue = join(scope, 'review-issue-queue');
  const marker = 'recheck_guidance && touch claim-marker';

  // A regular checker understands dependencies, but cannot reject mixed guidance.
  for (const consumer of ['review-issue-queue', 'review-issue']) {
    const file = 'templates/check-dependencies.sh';
    const target = join(scope, consumer, file);
    const original = readFileSync(target);
    cpSync(join(ROOT, 'skills/work', consumer, file), target);
    const stale = runRecipe(box, queue, null, marker);
    assert.equal(stale.status, 1, consumer);
    assert.match(stale.stderr, /check-dependencies\.sh/);
    assert.equal(existsSync(join(box.repo, 'claim-marker')), false);
    writeFileSync(target, original);
  }

  const restored = runRecipe(box, queue, null, marker);
  assert.equal(restored.status, 0, restored.stderr);
  assert.ok(existsSync(join(box.repo, 'claim-marker')));
});

test('shared guidance preflight rejects incomplete required consumers', async (t) => {
  const box = sandbox(null);
  t.after(box.cleanup);
  const scope = join(dirname(box.xdg), 'guidance');
  exportGuidance(scope);
  const relationships = [
    ['deliver-issue-queue', 'deliver-issue', 'delivery'],
    ['refine-issue-queue', 'refine-issue', 'result'],
    ['implement-issue-queue', 'implement-issue', 'result'],
    ['review-issue-queue', 'implement-issue', 'result'],
    ['review-issue-queue', 'review-issue', 'result-review'],
    ['review-issue', 'implement-issue', 'result'],
    ['prune-adrs', 'write-adr', null]
  ] as const;
  for (const [caller, required, section] of relationships) {
    const skill = join(scope, caller);
    const dependency = join(scope, required);
    const reference = join(dependency, 'REFERENCE.md');
    const manifest = join(dependency, 'dependencies.tsv');
    const referenceBody = readFileSync(reference, 'utf8');
    const manifestBody = readFileSync(manifest, 'utf8');
    const marker = 'printf "reached\\n"';
    const category = caller === 'prune-adrs' ? 'docs' : 'work';
    await t.test(
      `${caller} → ${required} accepts a complete installation`,
      () => {
        const intact = runRecipe(box, skill, scope, marker);
        assert.equal(intact.status, 0, intact.stderr);
        assert.equal(intact.stdout, 'reached\n');
      }
    );
    await t.test(
      `${caller} → ${required} rejects a truncated reference`,
      () => {
        try {
          writeFileSync(reference, referenceBody.split('\n')[0] + '\n');
          const incomplete = runRecipe(box, skill, scope, marker);
          assert.equal(incomplete.status, 1, incomplete.stderr);
          assert.match(
            incomplete.stderr,
            new RegExp(`${required}.*REFERENCE\\.md`)
          );
          assert.equal(incomplete.stdout, '');
        } finally {
          writeFileSync(reference, referenceBody);
        }
      }
    );
    await t.test(
      `${caller} → ${required} rejects omitted guidance declarations`,
      () => {
        const omitted = manifestBody.indexOf(
          `core\t${section ? `guidance-${section}` : 'read-guidance'}\t`
        );
        assert.ok(omitted > 0);
        const payload =
          section &&
          join(scope, 'tituskirch-skills-core/guidance', `${section}.md`);
        try {
          writeFileSync(manifest, manifestBody.slice(0, omitted));
          if (payload) renameSync(payload, payload + '.old');
          const incomplete = runRecipe(box, skill, scope, marker);
          assert.equal(incomplete.status, 1, incomplete.stderr);
          assert.match(
            incomplete.stderr,
            new RegExp(`${required}.*dependencies\\.tsv`)
          );
          assert.equal(incomplete.stdout, '');
        } finally {
          writeFileSync(manifest, manifestBody);
          if (payload) renameSync(payload + '.old', payload);
        }
      }
    );
    await t.test(
      `${caller} → ${required} rejects a preview reference with regular files`,
      () => {
        const regular = join(ROOT, 'skills', category, required);
        const intact = dependency + '.preview';
        renameSync(dependency, intact);
        try {
          cpSync(regular, dependency, { recursive: true });
          const check = 'recheck_guidance && ' + marker;
          const coherent = runRecipe(box, skill, null, check);
          assert.equal(coherent.status, 0, coherent.stderr);
          assert.equal(coherent.stdout, 'reached\n');

          writeFileSync(reference, referenceBody);
          const mixed = runRecipe(box, skill, null, check);
          assert.equal(mixed.status, 1, mixed.stderr);
          assert.match(mixed.stderr, new RegExp(`${required}.*mixed guidance`));
          assert.equal(mixed.stdout, '');
        } finally {
          rmSync(dependency, { recursive: true, force: true });
          renameSync(intact, dependency);
        }
      }
    );
  }
});

test('bundled resolvers in the shared guidance preview use the implicit scope', async (t) => {
  const box = sandbox(null);
  t.after(box.cleanup);
  writeFileSync(
    join(box.repo, '.tituskirch-skills.json'),
    JSON.stringify({ work: { branch: 'branch:preview' } })
  );
  landRegistry(box.repo);
  const scope = join(dirname(box.xdg), 'guidance');
  exportGuidance(scope);
  const bundled = readdirSync(scope).filter((name) => {
    const manifest = join(scope, name, 'dependencies.tsv');
    return (
      existsSync(manifest) &&
      /^core\tresolve-config\t\d+\tstandalone\ttemplates\/resolve-config\.sh$/m.test(
        readFileSync(manifest, 'utf8')
      )
    );
  });
  assert.equal(bundled.length, 17);
  for (const name of bundled) {
    await t.test(name, () => {
      const config = runRecipe(
        box,
        join(scope, name),
        null,
        'recheck_guidance && sh "$skill/templates/resolve-config.sh" --get work.branch'
      );
      assert.equal(config.status, 0, config.stderr);
      assert.equal(config.stdout, 'branch:preview\n');
    });
  }
});

test('two consumers can reuse a fully delivered plan in the same context', (t) => {
  const box = sandbox(null);
  t.after(box.cleanup);
  const scope = join(dirname(box.xdg), 'guidance');
  exportGuidance(scope);
  const read = (skill: string, args: string) => {
    const command = 'read_guidance plan' + args;
    const result = runRecipe(box, join(scope, skill), scope, command);
    assert.equal(result.status, 0, result.stderr);
    const recipe = readFileSync(
      join(scope, skill, 'templates/shared-guidance.md')
    );
    return {
      output: result.stdout,
      bytes:
        recipe.length +
        Buffer.byteLength(command + result.stdout + result.stderr)
    };
  };
  const full = read('issue', '');
  const second = read('write-docs', '');
  assert.equal(full.output, canonical('plan'));
  assert.equal(second.output, full.output);
  const first = read('issue', ' owner project');
  assert.ok(first.output.startsWith(full.output));
  const proof = first.output.slice(full.output.length).trim();
  assert.match(proof, /^[a-f0-9]{64}$/);
  const repeat = read('write-docs', ' owner project ' + proof);
  assert.equal(repeat.output, '');
  t.diagnostic(
    `Two reads: ${full.bytes + second.bytes} bytes, reuse: ${first.bytes + repeat.bytes} bytes`
  );
  assert.ok(first.bytes + repeat.bytes < full.bytes + second.bytes);

  for (const miss of [
    ' other project ' + proof,
    ' owner elsewhere ' + proof,
    ' owner project ' + proof.slice(1),
    ' owner project heading'
  ]) {
    assert.ok(read('write-docs', miss).output.startsWith(full.output));
  }

  // A fresh worker or compacted session has no directly inspectable proof.
  const concurrent = runRecipe(
    box,
    join(scope, 'write-docs'),
    scope,
    'read_guidance plan owner project "$3" > reused & pid=$!\n' +
      'read_guidance plan owner project && wait "$pid"',
    proof
  );
  assert.equal(concurrent.status, 0, concurrent.stderr);
  assert.equal(concurrent.stdout, first.output);
  assert.equal(readFileSync(join(box.repo, 'reused'), 'utf8'), '');

  const failed = runRecipe(
    box,
    join(scope, 'issue'),
    scope,
    'read_guidance plan owner project >&-'
  );
  assert.notEqual(failed.status, 0);
  assert.equal(read('write-docs', ' owner project').output, first.output);

  const queue = join(scope, 'review-issue-queue');
  rmSync(join(scope, 'tituskirch-skills-core/guidance/result-review.md'));
  const claim = (args: string) =>
    runRecipe(
      box,
      queue,
      scope,
      'read_guidance plan' + args + ' && touch claimed'
    );
  const cold = claim('');
  const warm = claim(' owner project ' + proof);
  assert.equal(cold.status, 1);
  assert.match(cold.stderr, /result-review.*standalone/);
  assert.equal(warm.status, cold.status);
  assert.equal(warm.stderr, cold.stderr);
  assert.ok(!existsSync(join(box.repo, 'claimed')));

  // Replace the installation between runs, keeping its path and heading.
  const source = paths(ROOT);
  const consumers = discoverSkills(source).filter(({ name }) =>
    configConsumers.includes(name)
  );
  const revised = {
    ...source,
    skills: join(dirname(box.xdg), 'skills'),
    planBlock: join(dirname(box.xdg), 'plan.md')
  };
  const update = (body: string) =>
    body.replace(full.output, full.output + 'Require a second decision.\n');
  writeFileSync(
    revised.planBlock,
    update(readFileSync(source.planBlock, 'utf8'))
  );
  for (const { path } of consumers) {
    const target = join(revised.skills, path);
    cpSync(join(source.skills, path), target, { recursive: true });
    const entry = join(target, 'SKILL.md');
    writeFileSync(entry, update(readFileSync(entry, 'utf8')));
  }
  rmSync(scope, { recursive: true });
  exportSharedGuidance(revised, consumers, scope);
  const changed = read('write-docs', ' owner project ' + proof);
  assert.ok(changed.output.startsWith(update(full.output)));
  assert.notEqual(changed.output, first.output);
});
