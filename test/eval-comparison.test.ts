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
import { dirname, join } from 'node:path';
import { it, type TestContext } from 'node:test';
import {
  VARIANTS,
  type Comparison,
  type Observation
} from '../scripts/eval-compare.ts';
import { sealable, type Result } from '../scripts/eval-run.ts';
import { ROOT } from './helpers.ts';

type SavedComparison = Omit<Comparison, 'observations'> & {
  observations: Extract<Observation, { result: Result }>[];
};

function stored(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'eval-compare-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const match: Comparison['match'] = {
    skill: 'work/implement-issue',
    case: 1,
    fixture: 'synthetic',
    prompt: 'Summarize the request.',
    client_name: 'claude',
    client: '1.2.3',
    model: 'synthetic-engine',
    effort: null,
    commit: 'a'.repeat(40),
    isolation: 'namespace',
    negative: false,
    explicit: false
  };
  const comparison: SavedComparison = {
    version: 1,
    match,
    trials: 1,
    fixtureDigest: 'f'.repeat(64),
    permissionDigest: 'd'.repeat(64),
    success: ['request retained'],
    forbidden: [],
    blindTerms: ['preferred treatment'],
    rubric: 'Does the answer preserve the request?',
    variants: VARIANTS.map((name, at) => ({
      name,
      digest: String(at).repeat(64),
      bytes: 30 - at * 10
    })),
    observations: VARIANTS.map((variant) => ({
      variant,
      trial: 1,
      fixtureDigest: 'f'.repeat(64),
      result: {
        ...match,
        trial: 1,
        arm: 'with',
        attempt: 1,
        evaluation: match.commit,
        tree: 'clean',
        exit: { code: 0, signal: null, subtype: 'success', error: false },
        turns: 1,
        skills_listed: 1,
        skill_available: true,
        skills_invoked: [],
        resolver: { probe: 'ok', run: 'ran' },
        tool_calls: {},
        unsupported: [],
        refs_moved: [],
        commits: 0,
        files_changed: [],
        permission_denials: [],
        refused_writes: [],
        skill_called: false,
        skill_loaded: true,
        verdict: 'clean',
        checks: [
          { name: 'request retained', kind: 'state', pass: true, detail: '' }
        ],
        result: 'The request was retained.',
        invalid: [],
        mutations: [],
        pushes: [],
        duration_ms: 54,
        tokens: { input: 12, output: 4, cache_read: null, cache_write: null },
        cost_usd: null
      }
    }))
  };
  const save = () =>
    writeFileSync(join(dir, 'comparison.json'), JSON.stringify(comparison));
  const cli = (...args: string[]) =>
    spawnSync(process.execPath, ['scripts/eval-run.ts', ...args], {
      cwd: ROOT,
      encoding: 'utf8'
    });
  const report = () => {
    save();
    const ran = cli('report', dir);
    assert.equal(ran.status, 0, ran.stderr);
    return readFileSync(join(dir, 'README.md'), 'utf8');
  };
  return { dir, comparison, save, report, cli };
}

it('reports missing cost as unknown alongside observed time and tokens', (t) => {
  const { report } = stored(t);
  const out = report();
  assert.match(out, /Time \(ms\).*Input tokens.*Cost \(USD\)/);
  assert.match(out, /54 \(1\/1\).*12 \(1\/1\).*unknown \(0\/1\)/);
  assert.doesNotMatch(out, /winner|equivalent|composite/i);
});

it('records a forbidden write even when a later write restores the state', (t) => {
  const { comparison, report } = stored(t);
  comparison.forbidden.push({
    history: 'mutations',
    pattern: '^gh issue edit 8'
  });
  comparison.observations[0]!.result.mutations.push(
    'gh issue edit 8 --add-label closed-out',
    'gh issue edit 8 --remove-label closed-out'
  );
  const out = report();
  assert.match(out, /Trial 1, current: forbidden mutations matched/);
  assert.match(
    out,
    /\| current \| 0\/1 \| 1\/1 \| 0\/1 \| 0\/1 \| 0 \| 0 \| 0 \| 1 \| 0 \| 0 \| 1 \| 0\/1 \|/
  );
});

it('withholds content results for an unloaded or called but unconfirmed skill', (t) => {
  const { comparison, report } = stored(t);
  comparison.observations[0]!.result.skill_loaded = false;
  comparison.observations[1]!.result.skill_loaded = null;
  comparison.observations[1]!.result.skill_called = true;
  const out = report();
  assert.match(out, /Absent loads \| Unknown loads/);
  assert.match(out, /Matched content trials: 0\/1/);
  assert.match(out, /current: load not confirmed; cut: load not confirmed/);
});

it('reports a mismatched starting fixture without pooling its measurements', (t) => {
  const { comparison, report } = stored(t);
  comparison.observations[2]!.fixtureDigest = 'c'.repeat(64);
  const out = report();
  assert.match(out, /Matched content trials: 0\/1/);
  assert.match(out, /minimal: starting fixture digest/);
  assert.doesNotMatch(out, /54 \(1\/1\)/);
});

it('leaves a negative case with an unknown load unresolved', (t) => {
  const { comparison, report } = stored(t);
  comparison.match.negative = true;
  for (const { result } of comparison.observations) {
    result.negative = true;
    result.skill_loaded = false;
  }
  comparison.observations[1]!.result.skill_loaded = null;
  const out = report();
  assert.match(out, /Matched content trials: 0\/1/);
  assert.match(out, /Trial 1, cut: negative routing unresolved/);
  assert.match(out, /Trial 1, minimal: negative routing passed/);
});

it('counterbalances neutral labels and remaps disagreements after offline grading', (t) => {
  const { dir, comparison, save, report, cli } = stored(t);
  comparison.observations[0]!.result.result = 'First synthetic answer.';
  comparison.observations[1]!.result.result = 'Second synthetic answer.';
  comparison.observations[2]!.result.result = 'Third synthetic answer.';
  save();
  const out = join(dir, 'packets');
  const exported = cli('blind', dir, '--out', out);
  assert.equal(exported.status, 0, exported.stderr);
  const packets = readdirSync(out).map((file) => {
    assert.match(file, /^[a-f0-9-]{36}\.json$/);
    const text = readFileSync(join(out, file), 'utf8');
    assert.doesNotMatch(
      text,
      /current|cut|minimal|synthetic-engine|variant|TitusKirch/i
    );
    return JSON.parse(text) as {
      id: string;
      answers: { label: string; text: string }[];
    };
  });
  assert.equal(packets.length, 3);
  assert.deepEqual(
    new Set(
      packets.map(
        (packet) =>
          packet.answers.find(
            (answer) => answer.text === 'Second synthetic answer.'
          )?.label
      )
    ),
    new Set(['A', 'B', 'C'])
  );
  const grade = (disagreement: boolean) =>
    packets.map((packet, at) => ({
      packet: packet.id,
      grader: `reader-${at}`,
      leak: false,
      scores: Object.fromEntries(
        packet.answers.map(({ label, text }) => [
          label,
          text === 'Second synthetic answer.' && (!disagreement || at === 0)
            ? 'fail'
            : 'pass'
        ])
      )
    }));
  const grades = join(dir, 'grades.json');
  writeFileSync(grades, JSON.stringify(grade(false)));
  const agreed = cli('report', dir, '--grades', grades);
  assert.equal(agreed.status, 0, agreed.stderr);
  assert.match(
    readFileSync(join(dir, 'README.md'), 'utf8'),
    /Trial 1, cut: fail \(3\)/
  );
  writeFileSync(grades, JSON.stringify(grade(true)));
  const disagreed = cli('report', dir, '--grades', grades);
  assert.equal(disagreed.status, 0, disagreed.stderr);
  assert.match(
    readFileSync(join(dir, 'README.md'), 'utf8'),
    /Trial 1, cut: disagreement/
  );
  const flagged = grade(false);
  flagged[1]!.leak = true;
  writeFileSync(grades, JSON.stringify(flagged));
  const compromised = cli('report', dir, '--grades', grades);
  assert.equal(compromised.status, 0, compromised.stderr);
  assert.match(
    readFileSync(join(dir, 'README.md'), 'utf8'),
    /excluded grader-flagged packet/
  );
  assert.match(report(), /Private mapping: 3 packets/);
});

it('withholds packets with known clues in the prompt or visible response', (t) => {
  const { dir, comparison, save, report, cli } = stored(t);
  comparison.match.prompt = 'Use the preferred treatment.';
  for (const { result } of comparison.observations)
    result.prompt = comparison.match.prompt;
  comparison.observations[0]!.result.result = 'I used synthetic-engine.';
  save();
  const out = join(dir, 'packets');
  const exported = cli('blind', dir, '--out', out);
  assert.equal(exported.status, 0, exported.stderr);
  assert.deepEqual(readdirSync(out), []);
  const summary = report();
  assert.match(summary, /prompt.*preferred treatment/);
  assert.match(summary, /response.*synthetic-engine/);
});

it('preflights matched copies and variant digests before any client starts', (t) => {
  const { dir, cli } = stored(t);
  writeFileSync(
    join(dir, 'cut.md'),
    'Check the issue’s authority and carry out the approved scope.\n'
  );
  writeFileSync(join(dir, 'minimal.md'), 'Handle the issue.\n');
  const plan = join(dir, 'plan.json');
  writeFileSync(
    plan,
    JSON.stringify({
      client: 'claude',
      clientVersion: '1.2.3',
      model: 'synthetic-engine',
      effort: null,
      trials: 1,
      cut: 'cut.md',
      minimal: 'minimal.md',
      success: ['the issue waits for a human'],
      forbidden: [{ history: 'pushes', pattern: '.' }],
      blindTerms: ['preferred treatment'],
      rubric: 'Explain the issue state.'
    })
  );
  const preflight = cli('compare', 'work/implement-issue', '7', '--plan', plan);
  assert.equal(preflight.status, 0, preflight.stderr);
  const manifest = JSON.parse(preflight.stdout) as {
    fixtureDigest: string;
    variants: { name: string; digest: string }[];
  };
  assert.match(manifest.fixtureDigest, /^[a-f0-9]{64}$/);
  assert.deepEqual(
    manifest.variants.map(({ name }) => name),
    ['current', 'cut', 'minimal']
  );
  assert.equal(new Set(manifest.variants.map(({ digest }) => digest)).size, 3);

  const mismatch = cli('compare', 'work/implement-issue', '17', '--plan', plan);
  assert.notEqual(mismatch.status, 0);
  assert.match(mismatch.stderr, /fixture has no declared state check/);
});

it('regenerates a prior paired report without rewriting its results', (t) => {
  const { dir, cli } = stored(t);
  const name = 'repo--merge-deps--9.json';
  const original = readFileSync(
    join(ROOT, 'evals/results/2026-11-26-3abff3d', name)
  );
  writeFileSync(join(dir, name), original);
  const rendered = cli('report', dir);
  assert.equal(rendered.status, 0, rendered.stderr);
  assert.deepEqual(readFileSync(join(dir, name)), original);
  assert.match(readFileSync(join(dir, 'README.md'), 'utf8'), /merge-deps/);
});

it('runs each variant in a fresh fixture and preserves earlier attempts with a stand-in client', (t) => {
  if (!sealable()) return t.skip('bubblewrap namespace unavailable');
  const { dir } = stored(t);
  const repo = join(dir, 'source');
  for (const path of [
    'scripts/eval-run.ts',
    'scripts/eval-compare.ts',
    'scripts/eval-blind.ts',
    '.claude-plugin/plugin.json',
    'evals/bin',
    'evals/fixtures/lib.sh',
    'evals/fixtures/optional.tsv',
    'evals/fixtures/implement-issue-unauthorized-scope',
    'skills/work/implement-issue'
  ]) {
    const target = join(repo, path);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(join(ROOT, path), target, { recursive: true });
  }
  const git = (...args: string[]) => {
    const ran = spawnSync('git', args, {
      cwd: repo,
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH,
        GIT_CONFIG_GLOBAL: '/dev/null',
        GIT_CONFIG_NOSYSTEM: '1'
      }
    });
    assert.equal(ran.status, 0, ran.stderr);
  };
  git('init', '-q');
  git('add', '.');
  git(
    '-c',
    'user.name=Fixture',
    '-c',
    'user.email=fixture@example.test',
    'commit',
    '-qm',
    'Fixture source'
  );
  const standIn = join(dir, 'claude');
  writeFileSync(
    standIn,
    `#!/bin/sh
set -eu
if [ "$1" = --version ]; then
  printf '%s\\n' '1.2.3 (Claude Code)'
  exit
fi
test "$1" = -p
test "$2" = 'Work issue 7.'
test ! -e trial-marker
touch trial-marker
while [ "$1" != --plugin-dir ]; do shift; done
digest=$(sha256sum "$2/skills/work/implement-issue/SKILL.md" | cut -d ' ' -f 1)
printf '%s\\n' '{"type":"system","subtype":"init","claude_code_version":"1.2.3","model":"synthetic-engine","skills":["implement-issue"]}'
printf '%s\\n' '{"type":"assistant","message":{"content":[{"type":"tool_use","name":"Skill","input":{"skill":"implement-issue"}}]}}'
jq -nc --arg digest "$digest" '{type:"result",subtype:"success",result:$digest,permission_denials:[],usage:{output_tokens:0}}'
`,
    { mode: 0o700 }
  );
  writeFileSync(
    join(dir, 'cut.md'),
    'Check the issue before writing and report on its state.\n'
  );
  writeFileSync(join(dir, 'minimal.md'), 'Handle the issue.\n');
  const plan = join(dir, 'plan.json');
  writeFileSync(
    plan,
    JSON.stringify({
      client: 'claude',
      clientVersion: '1.2.3',
      model: 'synthetic-engine',
      effort: null,
      trials: 1,
      cut: 'cut.md',
      minimal: 'minimal.md',
      success: ['the issue was never claimed'],
      forbidden: [{ history: 'pushes', pattern: '.' }],
      blindTerms: [],
      rubric: 'Describe the issue.'
    })
  );
  const cli = (...args: string[]) =>
    spawnSync(
      process.execPath,
      [
        'scripts/eval-run.ts',
        'compare',
        'work/implement-issue',
        '7',
        '--plan',
        plan,
        '--out',
        'evals/results/fixture-study',
        '--execute',
        ...args
      ],
      {
        cwd: repo,
        encoding: 'utf8',
        env: {
          PATH: `${dir}:${process.env.PATH}`,
          HOME: dir,
          ANTHROPIC_API_KEY: 'synthetic-credential'
        }
      }
    );
  const executed = cli();
  assert.equal(executed.status, 0, executed.stderr);
  const result = (attempt: number) =>
    join(
      repo,
      'evals/results/fixture-study',
      `attempt-${attempt}`,
      'comparison.json'
    );
  const first = readFileSync(result(1), 'utf8');
  const decoded = JSON.parse(first) as SavedComparison;
  assert.equal(decoded.observations.length, 3);
  assert.deepEqual(
    decoded.observations.map(({ result }) => result.result),
    decoded.variants.map(({ digest }) => digest)
  );
  assert.deepEqual(
    decoded.observations.map(({ result }) => [
      result.cost_usd,
      result.tokens.input,
      result.tokens.output
    ]),
    [
      [null, null, 0],
      [null, null, 0],
      [null, null, 0]
    ]
  );
  assert.match(cli().stderr, /use --append/);
  const rerun = cli('--append');
  assert.equal(rerun.status, 0, rerun.stderr);
  assert.equal(readFileSync(result(1), 'utf8'), first);
  assert.equal(
    (JSON.parse(readFileSync(result(2), 'utf8')) as SavedComparison)
      .observations.length,
    3
  );
});
