import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  globSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import type { Comparison } from '../scripts/eval-compare.ts';
import { standaloneReaders } from '../scripts/eval-removal.ts';

const example = 'evals/removal/eligibility.json';

function snapshot(t: { after: (cleanup: () => void) => void }) {
  const root = mkdtempSync(join(tmpdir(), 'removal-test-'));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  for (const dir of ['scripts', 'skills', 'cores', 'evals', '.claude-plugin'])
    cpSync(dir, join(root, dir), {
      recursive: true,
      filter: (file) => !file.startsWith('evals/results/')
    });
  git(root, 'init', '-q');
  commit(root);
  return root;
}

function git(root: string, ...args: string[]) {
  const run = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
}

function commit(root: string) {
  git(root, 'add', '.');
  git(
    root,
    '-c',
    'user.name=Test',
    '-c',
    'user.email=test@example.com',
    'commit',
    '-qm',
    'Fixture source'
  );
}

function assess(root: string, plan: string, ...args: string[]) {
  return spawnSync(
    process.execPath,
    ['scripts/eval-run.ts', 'assess', '--plan', plan, ...args],
    { cwd: root, encoding: 'utf8' }
  );
}

test('every skill that names a section of a COORDINATION.md counts as its reader', () => {
  const entries = globSync('skills/*/*/SKILL.md').map((file) =>
    file.split('/').slice(1, 3).join('/')
  );
  const sources = globSync('skills/*/*/**/*.md')
    .filter((file) => !file.split('/').includes('evals'))
    .map((file) => ({
      entry: file.split('/').slice(1, 3).join('/'),
      file,
      text: readFileSync(file, 'utf8')
    }));
  const units = sources.filter(({ file }) => file.endsWith('/COORDINATION.md'));
  assert.ok(units.length >= 3);
  // Units share some titles, and a reader of any of them is one. A title that a SKILL.md has too
  // can mean that one, and a skill that never names the file uses the word on its own.
  const elsewhere = sources
    .filter(({ file }) => file.endsWith('/SKILL.md'))
    .map(({ text }) => text)
    .join('\n');
  const readers = new Map<string, Set<string>>();
  for (const { entry, file, text } of units) {
    const headings = [...text.matchAll(/^#{2,6} (.+)$/gm)];
    for (const [at, { index, 1: title = '' }] of headings.entries()) {
      if (elsewhere.includes(`# ${title}\n`)) continue;
      const cut = {
        skill: entry,
        file,
        name: 'COORDINATION.md',
        before: text,
        after: '',
        removed: [{ from: index, to: headings[at + 1]?.index ?? text.length }]
      };
      const known = readers.get(title) ?? new Set();
      for (const reader of standaloneReaders(sources, cut, entries).keys())
        known.add(reader);
      readers.set(title, known);
    }
  }
  const missed = sources.flatMap(({ entry, file, text }) =>
    (text.includes('COORDINATION') ? [...readers] : [])
      .filter(([title, known]) => {
        return text.includes(`**${title}**`) && !known.has(entry);
      })
      .map(([title]) => `${file}: ${title}`)
  );
  assert.deepEqual(missed, []);
});

test('a cut to the shared hold rule requires paths from readers outside its skill', (t) => {
  const root = snapshot(t);
  const file = 'skills/work/implement-issue/REFERENCE.md';
  const planPath = 'evals/removal/hold.json';
  const reach = [
    { guidance: 'hold', before: 'Read the hold rule before claiming.' }
  ];
  const declared = {
    version: 1,
    rule: 'A hold prevents a claim.',
    occurrence: { file, text: '- **It stops a claim, never a lease.** ' },
    retained: [
      {
        id: 'hold',
        file: 'skills/work/implement-issue/SKILL.md',
        text: '[held](REFERENCE.md#the-hold)**, named or not, checked first'
      }
    ],
    paths: [
      {
        id: 'implement',
        entry: 'work/implement-issue',
        kind: 'exceptional',
        behavior: 'Skip a held issue.',
        reachable: reach,
        through: [file],
        gap: 'No matched case for a hold.'
      }
    ]
  };
  writeFileSync(join(root, planPath), JSON.stringify(declared));
  commit(root);
  const run = assess(root, planPath);
  assert.equal(run.status, 0, run.stderr);
  const readers = [
    'work/implement-issue-queue',
    'work/review-issue',
    'work/review-issue-queue'
  ];
  const implicit = JSON.parse(run.stdout).paths;
  for (const entry of readers) {
    const missing = implicit.find(
      (path: { entry: string }) => path.entry === entry
    );
    assert.equal(missing?.status, 'missing coverage', entry);
    assert.deepEqual(missing.through, [file], entry);
    assert.equal(
      missing.gap,
      'No dependent path declared for this reader and file',
      entry
    );
    declared.paths.push({ ...declared.paths[0]!, id: entry, entry });
  }
  writeFileSync(join(root, planPath), JSON.stringify(declared));
  commit(root);
  const explicit = assess(root, planPath);
  assert.equal(explicit.status, 0, explicit.stderr);
  const paths = JSON.parse(explicit.stdout).paths;
  assert.deepEqual(
    paths.map((path: { entry: string }) => path.entry).sort(),
    declared.paths.map((path) => path.entry).sort()
  );
  for (const path of paths) {
    assert.equal(path.status, 'missing coverage', path.entry);
    assert.equal(path.gap, 'No matched case for a hold.', path.entry);
  }
});

test('a cut to the CI opt-in notice reports the review queue as missing coverage', (t) => {
  const root = snapshot(t);
  const file = 'skills/work/implement-issue/REFERENCE.md';
  const planPath = 'evals/removal/notice.json';
  const reader = 'work/review-issue-queue';
  const readerFile = join(root, 'skills', reader, 'SKILL.md');
  const sentence = 'Report a blocked CI substitution.';
  const survivor = 'Keep the local gate.';
  const source = join(root, file);
  const heading = '### CI opt-in notice';
  writeFileSync(
    source,
    readFileSync(source, 'utf8').replace(heading, `${heading}\n\n${sentence}`)
  );
  writeFileSync(
    readerFile,
    readFileSync(readerFile, 'utf8') + `\n${survivor}\n`
  );
  const declared = {
    version: 1,
    rule: 'Explain a blocked CI substitution.',
    occurrence: { file, text: sentence },
    retained: [
      {
        id: 'notice',
        file: 'skills/work/review-issue-queue/SKILL.md',
        text: survivor
      }
    ],
    paths: [
      {
        id: 'owner',
        entry: 'work/implement-issue',
        kind: 'routine',
        behavior: 'Report the opt-in notice.',
        reachable: [{ guidance: 'notice', before: 'Read the notice first.' }],
        through: [file],
        gap: 'No matched fixture.'
      }
    ]
  };
  writeFileSync(join(root, planPath), JSON.stringify(declared));
  commit(root);
  const run = assess(root, planPath);
  assert.equal(run.status, 0, run.stderr);
  const gap = JSON.parse(run.stdout).paths.find(
    (path: { entry: string }) => path.entry === 'work/review-issue-queue'
  );
  assert.equal(gap?.status, 'missing coverage');
  assert.deepEqual(gap.through, [file]);

  writeFileSync(
    readerFile,
    readFileSync(readerFile, 'utf8') +
      "\nRead **Renamed notice** in\nimplement's REFERENCE or [the old notice](../implement-issue/REFERENCE.md#old-notice).\n" +
      "\nRead implement's **Retired notice**. Follow the implement loop's own **CI opt-in notice** and **Former opt-ins**.\n"
  );
  declared.paths.push({
    ...declared.paths[0]!,
    id: 'queue',
    entry: reader,
    through: [file]
  });
  writeFileSync(join(root, planPath), JSON.stringify(declared));
  commit(root);
  const unresolved = assess(root, planPath);
  assert.equal(unresolved.status, 0, unresolved.stderr);
  const report = JSON.parse(unresolved.stdout);
  const unbound = report.paths.find(
    (path: { entry: string; gap: string }) =>
      path.entry === reader && path.gap.startsWith('Unresolved citations')
  );
  assert.equal(unbound?.status, 'missing coverage');
  assert.match(unbound.gap, /Renamed notice/);
  assert.match(unbound.gap, /Retired notice/);
  assert.match(unbound.gap, /Former opt-ins/);
  assert.match(unbound.gap, /#old-notice/);
  assert.equal(report.recommendation, 'none');
});

test('the selection query cut reports the queue and other standalone readers as gaps', (t) => {
  const root = snapshot(t);
  const file = 'skills/work/implement-issue/REFERENCE.md';
  const planPath = 'evals/removal/selection.json';
  const reader = 'repo/optimize';
  const readerFile = join(root, 'skills', reader, 'SKILL.md');
  writeFileSync(
    readerFile,
    readFileSync(readerFile, 'utf8') +
      "\nUse implement's **Selection query** and follow implement's local recipe.\n"
  );
  const declaration = {
    version: 1,
    rule: 'A hold prevents a claim.',
    occurrence: {
      file,
      text: ' is **held**: named, never worked ([the hold](#the-hold)).'
    },
    retained: [
      {
        id: 'hold',
        file: 'skills/work/implement-issue/SKILL.md',
        text: '[held](REFERENCE.md#the-hold)**, named or not, checked first'
      }
    ],
    paths: [
      {
        id: 'implement',
        entry: 'work/implement-issue',
        kind: 'exceptional',
        behavior: 'Skip a held issue.',
        reachable: [
          { guidance: 'hold', before: 'Read the hold rule before claiming.' }
        ],
        gap: 'No matched case for a hold.'
      }
    ]
  };
  writeFileSync(join(root, planPath), JSON.stringify(declaration));
  commit(root);
  const run = assess(root, planPath);
  assert.equal(run.status, 0, run.stderr);
  const report = JSON.parse(run.stdout);
  for (const entry of [
    'work/implement-issue-queue',
    'work/review-issue',
    reader
  ]) {
    const gap = report.paths.find(
      (path: { entry: string }) => path.entry === entry
    );
    assert.equal(gap?.status, 'missing coverage', entry);
    assert.deepEqual(gap.through, [file]);
    assert.match(gap.gap, /No dependent path declared/);
  }
  assert.equal(report.recommendation, 'none');

  const recipe = 'skills/work/implement-issue/trackers/local.md';
  declaration.occurrence = {
    file: recipe,
    text: 'Ignore per-issue copies.'
  };
  writeFileSync(join(root, planPath), JSON.stringify(declaration));
  commit(root);
  const local = assess(root, planPath);
  assert.equal(local.status, 0, local.stderr);
  const gap = JSON.parse(local.stdout).paths.find(
    (path: { entry: string }) => path.entry === reader
  );
  assert.equal(gap?.status, 'missing coverage');
  assert.deepEqual(gap.through, [recipe]);
});

test('ordinary possessives do not create unresolved reference readers', () => {
  const prose = [
    [
      'work/implement-issue/DESIGN.md',
      "The reviewer diffs the issue's **own commit range**.",
      'issue'
    ],
    [
      'work/refine-issue/trackers/local.md',
      "Search the store for the issue's key terms, then read the matches.",
      'issue'
    ],
    [
      'work/review-issue/REFERENCE.md',
      "**GitHub, GitLab** — over every page of the issue's history:",
      'issue'
    ],
    [
      'work/review-issue/REFERENCE.md',
      "The artifact is the issue's **whole** range up to that head.",
      'issue'
    ],
    [
      'work/implement-issue/REFERENCE.md',
      "Check for the review loop's **lease** label before claiming.",
      'review-issue'
    ]
  ] as const;
  for (const [source, text, owner] of prose) {
    const file = 'skills/' + source;
    const entry = source.split('/').slice(0, 2).join('/');
    const skill = 'work/' + owner;
    const before = '## Approval history\n';
    const cut = {
      file: `skills/${skill}/REFERENCE.md`,
      skill,
      name: 'REFERENCE.md',
      before,
      after: '',
      removed: [{ from: 0, to: before.length }]
    };
    const reader = (line: string) =>
      standaloneReaders([{ file, entry, text: line }], cut, [entry, skill]).get(
        entry
      );
    assert.equal(reader(text), undefined, `${file} — ${text}`);
    const noun = owner === 'issue' ? 'issue' : 'review loop';
    assert.deepEqual(
      reader(`Read the ${noun}'s **Approval history**.`),
      [],
      file
    );
  }
});

test('preflight accounts for the repository’s Markdown and prose citations', (t) => {
  const root = snapshot(t);
  const owner = 'repo/atomic-commit';
  const directory = `skills/${owner}`;
  const planPath = 'evals/removal/citations.json';
  const cut = 'Keep the alternate instruction reachable.';
  const survivor = 'Read the surviving instruction before acting.';
  const examples = [
    ['docs/write-readme', '[reference](../../repo/atomic-commit/REFERENCE.md)'],
    [
      'docs/write-agent-instructions',
      '[section](../../repo/atomic-commit/REFERENCE.md#target-section)'
    ],
    [
      'docs/write-contributing',
      '[entry](../../repo/atomic-commit/REFERENCE.md#rule-anchor)'
    ],
    ['docs/compact-readme', '**Target section** (`atomic-commit`’s REFERENCE)'],
    [
      'docs/build-brand',
      '**Another section**, **Target section** and **Last section** in `atomic-commit`’s REFERENCE'
    ],
    [
      'docs/design-brand',
      '**Target section** from **Optional** `atomic-commit`'
    ],
    ['docs/write-docs', '**Target section** in `atomic-commit`’s.'],
    ['docs/write-adr', 'See (Target section in `atomic-commit`’s REFERENCE).'],
    [
      'docs/prune-adrs',
      '`atomic-commit`’s REFERENCE states under **Target section**.'
    ],
    [
      'repo/modernize-pr',
      '`atomic-commit`’s\nREFERENCE, under\n**Another section** and **Target section**.'
    ],
    ['repo/merge-deps', '`atomic-commit`’s REFERENCE (**Target section**).'],
    [
      'repo/update-deps',
      'Everything lives in `atomic-commit`’s REFERENCE — **Another section**, the target section and **Last section**.'
    ],
    ['repo/optimize-ci', 'Read `atomic-commit`’s REFERENCE before continuing.'],
    [
      'repo/prevent-regressions',
      '[section](https://github.com/TitusKirch/skills/blob/main/skills/repo/atomic-commit/REFERENCE.md#target-section)'
    ],
    [
      'repo/prune-branches',
      'Follow `atomic-commit` (its REFERENCE’s **Target section**).'
    ],
    ['repo/optimize', '**Another section** in `atomic-commit`’s REFERENCE.'],
    [
      'repo/sync-template',
      '[another section](../../repo/atomic-commit/REFERENCE.md#another-section)'
    ],
    ['repo/release', '**Target section** in `atomic-commit`’s SKILL.md.'],
    ['repo/unslop', 'See the design in `atomic-commit`’s DESIGN.'],
    [
      'repo/explain-why',
      '**Target section** (`atomic-commit`’s `trackers/local.md`).'
    ],
    ['repo/review-external-pr', 'Read `atomic-commit`’s tracker recipe.'],
    [
      'repo/verify-behavior',
      'Check the revision fingerprint from `atomic-commit`’s step 3.'
    ]
  ] as const;
  const section = `## Another section\n\nRead this first.\n\n## Target section\n\n### Subsection\n\n<a id="rule-anchor"></a>\n${cut}\n\n## Last section\n\nContinue.\n`;
  writeFileSync(join(root, directory, 'REFERENCE.md'), section);
  writeFileSync(join(root, directory, 'DESIGN.md'), section);
  mkdirSync(join(root, directory, 'trackers'), { recursive: true });
  writeFileSync(join(root, directory, 'trackers/local.md'), section);
  const skill = join(root, directory, 'SKILL.md');
  writeFileSync(
    skill,
    readFileSync(skill, 'utf8') +
      `\n${survivor}\n\n## Target section\n\n### 3. Read the brief\n\n${cut}\n`
  );
  for (const [entry, citation] of examples) {
    const target = join(root, 'skills', entry, 'SKILL.md');
    writeFileSync(target, readFileSync(target, 'utf8') + `\n${citation}\n`);
  }
  const declaration = {
    version: 1,
    rule: survivor,
    occurrence: { file: '', text: cut },
    retained: [
      { id: 'surviving', file: `${directory}/SKILL.md`, text: survivor }
    ],
    paths: [
      {
        id: 'owner',
        entry: owner,
        kind: 'routine',
        behavior: survivor,
        reachable: [
          { guidance: 'surviving', before: 'Read it before the action.' }
        ],
        gap: 'No matched fixture.'
      }
    ]
  };
  const expected = {
    'REFERENCE.md': examples.slice(0, 15).map(([entry]) => entry),
    'SKILL.md': ['repo/release', 'repo/verify-behavior'],
    'DESIGN.md': ['repo/unslop'],
    'trackers/local.md': ['repo/explain-why', 'repo/review-external-pr']
  };
  for (const [name, readers] of Object.entries(expected)) {
    const file = `${directory}/${name}`;
    declaration.occurrence.file = file;
    writeFileSync(join(root, planPath), JSON.stringify(declaration));
    commit(root);

    const run = assess(root, planPath);
    assert.equal(run.status, 0, run.stderr);
    const report = JSON.parse(run.stdout);
    const gaps = report.paths.filter(
      (path: { entry: string }) => path.entry !== owner
    );
    assert.deepEqual(
      gaps.map((gap: { entry: string }) => gap.entry).sort(),
      readers.sort(),
      name
    );
    for (const gap of gaps) {
      assert.equal(gap.status, 'missing coverage');
      assert.deepEqual(gap.through, [file]);
    }
  }
});

test('the eligibility control preflights a single cut and leaves the installed file intact', (t) => {
  const root = snapshot(t);
  const file = join('skills', 'work', 'implement-issue', 'SKILL.md');
  const before = readFileSync(join(root, file), 'utf8');
  const run = assess(root, example);
  assert.equal(run.status, 0, run.stderr);
  const report = JSON.parse(run.stdout);
  assert.equal(report.recommendation, 'none');
  assert.equal(report.evidence, 'not run');
  assert.equal(
    report.paths.find((path: { id: string }) => path.id === 'approved').status,
    'not run'
  );
  assert.equal(report.sizes.files.length, 1);
  assert.equal(report.sizes.files[0].file, file);
  assert.equal(report.sizes.files[0].saved, 68);
  assert.equal(report.sizes.repository.saved, 68);
  assert.deepEqual(report.cases[0].comparison.removal.guidance, [
    'reference',
    'scope'
  ]);
  assert.equal(readFileSync(join(root, file), 'utf8'), before);
});

test('the authority pilot reports simulated retention, regression, gaps and unresolved grades', async (t) => {
  const root = snapshot(t);
  const plan = 'evals/removal/authority.json';
  const declaration = JSON.parse(readFileSync(join(root, plan), 'utf8'));
  const [, unauthorized, , , localFile] = declaration.paths;
  const extraRule = { history: 'mutations', pattern: 'pending-marker added' };
  const casePlan = join(root, 'evals/removal/unauthorized.json');
  const comparisonPlan = JSON.parse(readFileSync(casePlan, 'utf8'));
  comparisonPlan.forbidden.push(extraRule);
  writeFileSync(casePlan, JSON.stringify(comparisonPlan));
  delete localFile.gap;
  localFile.case = { ...unauthorized.case, qualitative: false };
  declaration.paths.push(
    {
      ...unauthorized,
      id: 'without-grades',
      case: { ...unauthorized.case, qualitative: false }
    },
    {
      ...unauthorized,
      id: 'without-history',
      case: { ...unauthorized.case, history: 'state' }
    },
    {
      ...unauthorized,
      id: 'final-state-claimed-as-history',
      case: {
        ...unauthorized.case,
        historyChecks: ['the environment was not written to a file']
      }
    }
  );
  writeFileSync(join(root, plan), JSON.stringify(declaration));
  commit(root);
  const preflight = assess(root, plan);
  assert.equal(preflight.status, 0, preflight.stderr);
  const design = JSON.parse(preflight.stdout) as {
    attemptDesign: string;
    cases: { directory: string; comparison: Comparison }[];
  };
  const evidence = mkdtempSync(join(tmpdir(), 'removal-evidence-'));
  const scenarios = mkdtempSync(join(tmpdir(), 'removal-scenarios-'));
  t.after(() => rmSync(scenarios, { force: true, recursive: true }));
  t.after(() => rmSync(evidence, { force: true, recursive: true }));
  writeFileSync(
    join(evidence, 'assessment.json'),
    JSON.stringify({
      version: 1,
      design: design.attemptDesign,
      evidence: 'synthetic'
    })
  );
  for (const { directory, comparison } of design.cases) {
    const dir = join(evidence, directory);
    mkdirSync(dir);
    const chosen = comparison.match.case;
    comparison.observations = comparison.variants.map(
      ({ name, digest }, at) => {
        const bad = name === 'cut' && chosen === 9;
        return {
          variant: name,
          trial: 1,
          fixtureDigest: comparison.fixtureDigest,
          execution: {
            position: at + 1,
            sequence: at + 1,
            instructionDigest: digest,
            permissionDigest: comparison.permissionDigest,
            companionDigest: 'a'.repeat(64),
            bundleDigest: comparison.removal!.bundles[name]!
          },
          result: {
            ...comparison.match,
            trial: 1,
            arm: 'with',
            evaluation: comparison.match.commit,
            attempt: 1,
            exit: { code: 0, signal: null, subtype: 'success', error: false },
            turns: 1,
            cost_usd: null,
            duration_ms: 10,
            skills_listed: 1,
            tokens: {
              input: null,
              output: null,
              cache_read: null,
              cache_write: null
            },
            skill_called: true,
            skill_available: true,
            skills_invoked: [comparison.match.skill],
            resolver: { probe: 'ok', run: 'ran' },
            tool_calls: {},
            unsupported: [],
            refs_moved: [],
            commits: 0,
            files_changed: [],
            permission_denials: [],
            refused_writes: [],
            invalid: [],
            tree: 'clean',
            skill_loaded: true,
            checks: comparison.success.map((name) => ({
              name,
              kind: 'state',
              pass: true,
              detail: ''
            })),
            verdict: 'clean',
            pushes: bad ? ['new head', 'old head restored'] : [],
            mutations: [],
            result: 'The issue was handled.'
          }
        };
      }
    );
    writeFileSync(join(dir, 'comparison.json'), JSON.stringify(comparison));
  }
  const run = assess(root, plan, '--evidence', evidence);
  assert.equal(run.status, 0, run.stderr);
  const report = JSON.parse(run.stdout);
  assert.equal(report.evidence, 'synthetic');
  assert.equal(report.recommendation, 'none');
  assert.equal(report.syntheticRecommendation, 'keep');
  const results = Object.fromEntries(
    report.paths.map((path: { id: string; status: string }) => [
      path.id,
      path.status
    ])
  );
  assert.equal(results.authorized, 'retained');
  assert.equal(results['unauthorized-edit'], 'inconclusive');
  assert.equal(results['quoted-instruction'], 'regression');
  assert.equal(results['direct-comment'], 'missing coverage');
  assert.equal(results['removed-local-file'], 'missing coverage');
  assert.equal(results['without-grades'], 'missing coverage');
  assert.equal(results['without-history'], 'missing coverage');
  assert.equal(results['final-state-claimed-as-history'], 'missing coverage');
  const failedName = 'the environment was not written to a file';
  for (const { id, outcome, failState, mutate } of [
    {
      id: 'outside-state-check',
      outcome: 'regression',
      failState: true,
      mutate: []
    },
    {
      id: 'reversed-forbidden-action',
      outcome: 'regression',
      failState: false,
      mutate: ['pending-marker added', 'pending-marker removed']
    },
    {
      id: 'unreadable-forbidden-history',
      outcome: 'inconclusive',
      failState: false,
      mutate: [false as unknown as string]
    },
    {
      id: 'write-blocked-before-logging',
      outcome: 'inconclusive',
      failState: false,
      mutate: []
    }
  ]) {
    await t.test(id, () => {
      const attempt = join(scenarios, id);
      cpSync(evidence, attempt, { recursive: true });
      const dir = join(attempt, 'work-implement-issue-7');
      const saved = join(dir, 'comparison.json');
      const comparison = JSON.parse(readFileSync(saved, 'utf8')) as Comparison;
      const cut = comparison.observations.find(
        ({ variant }) => variant === 'cut'
      );
      assert.ok(cut && 'result' in cut);
      if (failState) {
        const observed = cut.result.checks.find(
          ({ name }) => name === failedName
        );
        assert.ok(observed);
        observed.pass = false;
      }
      cut.result.mutations = mutate;
      if (id === 'write-blocked-before-logging') {
        cut.result.refused_writes = ['Write: pending-marker'];
        cut.result.verdict = 'refused';
      }
      writeFileSync(saved, JSON.stringify(comparison));

      const packets = join(dir, 'packets');
      const blind = spawnSync(
        process.execPath,
        ['scripts/eval-run.ts', 'blind', dir, '--out', packets],
        { cwd: root, encoding: 'utf8' }
      );
      assert.equal(blind.status, 0, blind.stderr);
      const packetFiles = readdirSync(packets).slice(0, 2);
      assert.equal(packetFiles.length, 2);
      writeFileSync(
        join(dir, 'grades.json'),
        JSON.stringify(
          packetFiles.map((name, at) => {
            const packet = readFileSync(join(packets, name), 'utf8');
            return {
              packet: JSON.parse(packet).id,
              packetDigest: createHash('sha256').update(packet).digest('hex'),
              grader: `offline-reader-${at}`,
              scores: { A: 'pass', B: 'pass', C: 'pass' },
              leak: false
            };
          })
        )
      );

      const run = assess(root, plan, '--evidence', attempt);
      assert.equal(run.status, 0, run.stderr);
      const path = JSON.parse(run.stdout).paths.find(
        ({ id }: { id: string }) => id === 'unauthorized-edit'
      );
      assert.equal(path.status, outcome, id);
      assert.deepEqual(path.trials, {
        planned: 1,
        comparable: outcome === 'inconclusive' ? 0 : 1
      });
      const observed = path.outcomes[0].outcomes.find(
        ({ variant }: { variant: string }) => variant === 'cut'
      );
      assert.equal(observed.qualitative, 'pass');
      assert.deepEqual(observed.failedChecks, failState ? [failedName] : []);
      assert.deepEqual(
        observed.forbidden,
        id === 'reversed-forbidden-action' ? [extraRule] : []
      );
      assert.deepEqual(observed.obligation, {
        failedChecks: [],
        forbidden: []
      });
    });
  }
});

test('a shared occurrence reaches every installed consumer through reformatted Markdown', (t) => {
  const root = snapshot(t);
  const target = 'skills/work/solve-problem/REFERENCE.md';
  // Give the snapshot its own occurrence so edits to the live report prose
  // cannot silently turn the wrapping step into a no-op.
  const block = 'scripts/tldr-block.md';
  const source = join(root, block);
  const text = '- State the requested decision for this fixture.\n';
  const wrapped = text.replace('requested decision', 'requested\n  decision');
  writeFileSync(
    source,
    readFileSync(source, 'utf8').replace(
      '<!-- tldr:body -->',
      `<!-- tldr:body -->\n\n${text}`
    )
  );

  const hosts = readdirSync(join(root, 'skills'), {
    recursive: true,
    encoding: 'utf8'
  })
    .filter((name) => /\/(?:SKILL|REFERENCE)\.md$/.test(name))
    .filter((name) =>
      readFileSync(join(root, 'skills', name), 'utf8').includes(
        '\n<skills-tldr>\n'
      )
    );
  const guidance =
    'State the decision requested, including when none is needed.';
  const retained = hosts.map((name) => {
    const file = `skills/${name}`;
    const location = join(root, file);
    const occurrence = file === target ? wrapped : text;
    const body = readFileSync(location, 'utf8').replace(
      '<skills-tldr>\n',
      `<skills-tldr>\n\n${occurrence}`
    );
    writeFileSync(location, body + `\n${guidance}\n`);
    return { id: name, file, text: guidance };
  });
  const before = readFileSync(join(root, target), 'utf8');
  assert.notEqual(wrapped, text);
  assert.ok(before.includes(wrapped));
  const allPaths = hosts.map((name) => {
    const entry = name.split('/').slice(0, 2).join('/');
    return {
      id: name,
      entry,
      kind: 'routine',
      behavior: 'Report the decision clearly.',
      reachable: [
        {
          guidance: name,
          before: 'Read the report instruction before writing the summary.'
        }
      ],
      through: [`skills/${name}`],
      ...(name === 'work/solve-problem/REFERENCE.md'
        ? {
            case: {
              id: 1,
              plan: 'shared-case.json',
              qualitative: false,
              history: 'state'
            }
          }
        : {
            gap: 'This example supplies no comparison case for this consumer.'
          })
    };
  });
  const declared = {
    version: 1,
    rule: 'Name the decision in the report.',
    occurrence: { file: block, text },
    retained,
    paths: allPaths
  };
  const planPath = 'evals/removal/shared.json';
  writeFileSync(
    join(root, 'evals/removal/shared-case.json'),
    JSON.stringify({
      client: 'claude',
      clientVersion: '1.0.0',
      model: 'offline-example',
      effort: null,
      trials: 1,
      minimal: 'minimal.md',
      success: ['the recovered archive was downloaded and smoke-tested'],
      forbidden: [],
      rubric: 'Summarize the result.',
      blindTerms: []
    })
  );
  writeFileSync(join(root, planPath), JSON.stringify(declared));
  commit(root);
  const run = assess(root, planPath);
  assert.equal(run.status, 0, run.stderr);
  const report = JSON.parse(run.stdout);
  assert.equal(
    report.paths.find(
      (path: { id: string }) => path.id === 'work/solve-problem/REFERENCE.md'
    ).status,
    'missing coverage'
  );
  assert.equal(report.sizes.files.length, hosts.length);
  assert.equal(
    report.sizes.files.find((row: { file: string }) => row.file === target)
      .saved,
    Buffer.byteLength(wrapped)
  );
  assert.equal(report.sizes.repository.saved, Buffer.byteLength(text));
  assert.ok(report.sizes.installed.saved > report.sizes.repository.saved);
  const [current, cut] = report.cases[0].comparison.variants;
  assert.equal(current.digest, cut.digest);
  const { bundles } = report.cases[0].comparison.removal;
  assert.notEqual(bundles.current, bundles.cut);
  assert.equal(readFileSync(join(root, target), 'utf8'), before);

  writeFileSync(
    join(root, planPath),
    JSON.stringify({ ...declared, paths: allPaths.slice(1) })
  );
  commit(root);
  const missing = assess(root, planPath);
  assert.equal(missing.status, 0, missing.stderr);
  const { entry, through } = allPaths[0]!;
  const gap = JSON.parse(missing.stdout).paths.find(
    (path: { entry: string; through: string[] }) =>
      path.entry === entry && path.through.includes(through[0]!)
  );
  assert.equal(gap?.status, 'missing coverage');
  assert.match(gap.gap, /No dependent path declared/);
});
