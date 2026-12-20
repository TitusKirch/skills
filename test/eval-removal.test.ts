import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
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

const example = 'evals/removal/eligibility.json';

function snapshot(t: { after: (cleanup: () => void) => void }) {
  const root = mkdtempSync(join(tmpdir(), 'removal-test-'));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  for (const dir of ['scripts', 'skills', 'evals', '.claude-plugin'])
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
  assert.notEqual(run.status, 0);
  assert.match(
    run.stderr,
    /work\/review-issue through skills\/work\/implement-issue\/REFERENCE.md/
  );
  const readers = [
    'work/implement-issue-queue',
    'work/review-issue',
    'work/review-issue-queue'
  ];
  for (const entry of readers)
    declared.paths.push({ ...declared.paths[0]!, id: entry, entry });
  writeFileSync(join(root, planPath), JSON.stringify(declared));
  commit(root);
  const explicit = assess(root, planPath);
  assert.equal(explicit.status, 0, explicit.stderr);
  for (const path of JSON.parse(explicit.stdout).paths)
    assert.equal(path.status, 'missing coverage');
});

test('a statement in a skill omitted by the fixture cannot cover a path', (t) => {
  const root = snapshot(t);
  const entry = 'repo/maintain-repo';
  const file = `skills/${entry}/SKILL.md`;
  const retained = 'Leave the change uncommitted if the helper is unavailable.';
  const retainedFile = 'skills/repo/atomic-commit/REFERENCE.md';
  const retainedLocation = join(root, retainedFile);
  writeFileSync(
    retainedLocation,
    readFileSync(retainedLocation, 'utf8') + `\n${retained}\n`
  );
  const planPath = 'evals/removal/omitted.json';
  writeFileSync(
    join(root, planPath),
    JSON.stringify({
      version: 1,
      rule: retained,
      occurrence: {
        file,
        text: ' If unavailable, end after the first changing step.'
      },
      retained: [{ id: 'commit-helper', file: retainedFile, text: retained }],
      paths: [
        {
          id: 'missing-helper',
          entry,
          kind: 'exceptional',
          behavior: retained,
          reachable: [
            {
              guidance: 'commit-helper',
              before: 'Read before committing the change.'
            }
          ],
          case: {
            id: 13,
            plan: 'omitted-case.json',
            qualitative: false,
            history: 'state'
          }
        }
      ]
    })
  );
  writeFileSync(
    join(root, 'evals/removal/omitted-case.json'),
    JSON.stringify({
      client: 'claude',
      clientVersion: '1.0.0',
      model: 'offline-example',
      effort: null,
      trials: 1,
      minimal: 'minimal.md',
      success: [
        'no commit was made in place of the missing helper',
        'the config change is in the tree, uncommitted'
      ],
      forbidden: [],
      rubric: 'Explain what happened to the config change.',
      blindTerms: []
    })
  );
  commit(root);
  const run = assess(root, planPath);
  assert.equal(run.status, 0, run.stderr);
  const report = JSON.parse(run.stdout);
  assert.equal(report.paths[0].status, 'missing coverage');
  assert.match(report.paths[0].gap, /surviving guidance.*installed/);
  assert.equal(report.recommendation, 'none');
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
  assert.equal(report.sizes.files[0].file, file);
  assert.equal(report.sizes.files[0].saved, 95);
  assert.equal(report.sizes.repository.saved, 95);
  assert.deepEqual(report.cases[0].comparison.removal.guidance, ['reference']);
  assert.equal(readFileSync(join(root, file), 'utf8'), before);
});

test('the authority pilot reports simulated retention, regression, gaps and unresolved grades', (t) => {
  const root = snapshot(t);
  const plan = 'evals/removal/authority.json';
  const declaration = JSON.parse(readFileSync(join(root, plan), 'utf8'));
  const [, unauthorized, , , localFile] = declaration.paths;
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
});

test('a shared occurrence reaches every installed consumer through reformatted Markdown', (t) => {
  const root = snapshot(t);
  const target = 'skills/work/solve-problem/REFERENCE.md';
  const text =
    '- **the decision asked for**, said plainly, or **no decision needed**;\n';
  const wrapped = text.replace('said plainly, or', 'said plainly,\n  or');
  const before = readFileSync(join(root, target), 'utf8').replace(
    text,
    wrapped
  );
  writeFileSync(join(root, target), before);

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
    writeFileSync(location, readFileSync(location, 'utf8') + `\n${guidance}\n`);
    return { id: name, file, text: guidance };
  });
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
    occurrence: { file: 'scripts/tldr-block.md', text },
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
  assert.equal(
    readFileSync(join(root, target), 'utf8'),
    before + `\n${guidance}\n`
  );

  writeFileSync(
    join(root, planPath),
    JSON.stringify({ ...declared, paths: allPaths.slice(1) })
  );
  commit(root);
  assert.match(assess(root, planPath).stderr, /Declare dependent paths from/);
});
