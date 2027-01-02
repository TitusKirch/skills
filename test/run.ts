// Which tests run when.
//
//   node test/run.ts           every test file that is neither slow nor part of the eval harness
//   node test/run.ts --full    the same, plus the slow files
//   node test/run.ts --evals   the eval harness: fixture worlds, graders and the runner itself
//
// A new test file runs by default. It moves to SLOW only with a reason: it has to start many
// programs, and the pull request check has 30 seconds. In CI an unlisted file over LIMIT_MS
// is timed again on its own and fails the run if it is still over.
// Arguments after the mode go to `node --test`, for example `--test-name-pattern=…`.

import { spawnSync } from 'node:child_process';
import { globSync, mkdtempDisposableSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { run } from 'node:test';
import { spec } from 'node:test/reporters';

// Several times what the slowest unlisted file needs, because hosted runners differ that much.
const LIMIT_MS = 10_000;

const SLOW: Record<string, string> = {
  'address-review-recipes': 'replays review threads against a stub forge',
  'build-brand': 'renders wordmarks and favicons',
  'conformance-execution':
    'drives the validator script through stub containers',
  'convert-config': 'converts every retired config shape through the resolver',
  farm: 'starts nested test runs',
  'handoff-recipes': 'hands work over between real branches',
  'installation-operations': 'installs, links and repairs whole skill suites',
  'link-destinations': 'links every skill into real client folders',
  'maintain-schedule': 'installs and removes timers for every scheduler',
  'merge-deps-recipes': 'assesses dependency requests in fixture repositories',
  'migrate-holds':
    'previews about 100 configs through the migration tool and the readers it starts',
  'optional-probes': 'starts a nested run with every optional client',
  'parallel-delivery':
    'replays a whole delivery with about 1,800 processes in a row',
  'project-store':
    'restarts local workflows across linked checkouts and private Git stores',
  'prune-adrs': 'rewrites references across generated ADR logs',
  'prune-branches-recipes': 'classifies branches in real repositories',
  'refine-issue-recipes': 'runs the refinement recipes for every tracker',
  'release-recipes': 'builds repositories with releases to walk',
  'resolve-config': 'resolves hundreds of layered configs in fresh shells',
  'rolling-admission': 'replays whole drains through the scheduler',
  'shared-config-pilot': 'exports and rolls back complete installations',
  'shared-guidance':
    'checks provider and consumer bindings in fresh shells across install layouts',
  'shared-work-helpers': 'exports and rolls back complete installations',
  'skill-dependencies': 'syncs broken copies of the suite',
  'skill-sizes': 'measures suites across several repository histories',
  'specialist-dispatch':
    'replays advisory workers for a review through the real ledgers and guard',
  'supervise-repo-recipes': 'replays supervision passes and merges',
  'task-allowance': 'replays drains that compete for one allowance',
  'triage-inbox-recipes': 'commits issue files and pages an inbox',
  'update-deps-recipes': 'runs stub package managers over fixture projects',
  'update-installations':
    'inspects installed copies in every state with a real Git and the update tool',
  'verify-run': 'starts sandboxed gates and cuts them off',
  'work-loop-effort': 'races shells for the last reservation',
  'work-loop-landing': 'lands work across real remotes',
  'work-loop-recipes': 'runs every work-loop command in fresh shells',
  worklock: 'waits for locks to be contended and to expire',
  'workspace-mixed':
    'replays five repository preflights, real supervisor locks and four task visits',
  'worktree-cleanup': 'removes linked worktrees in every state'
};

const nameOf = (file: string) => basename(file, '.test.ts');
const isEval = (name: string) =>
  name.startsWith('eval-') || name === 'ci-evidence';

interface Timing {
  file: string;
  ms: number;
}
const report = (timings: Timing[]) =>
  timings
    .map(({ file, ms }) => `${nameOf(file)} took ${Math.round(ms)} ms`)
    .join(', ');

/** Runs the files and returns the ordinary ones that went over the limit. */
async function timed(selected: string[], concurrency: number) {
  const late: Timing[] = [];
  const tests = run({ files: selected, concurrency });
  tests.on('test:summary', ({ success, file, duration_ms }) => {
    if (!success) process.exitCode = 1;
    if (file && mode === '' && duration_ms > LIMIT_MS)
      late.push({ file, ms: duration_ms });
  });
  await pipeline(tests, spec(), process.stdout, { end: false });
  return late;
}

const args = process.argv.slice(2);
const mode = ['--full', '--evals'].includes(args[0] ?? '') ? args.shift() : '';

const all = globSync('test/*.test.ts').sort();
for (const name of Object.keys(SLOW))
  if (!all.some((file) => nameOf(file) === name))
    throw new Error(`test/run.ts lists ${name}, which does not exist`);

const files = all.filter((file) => {
  const name = nameOf(file);
  if (isEval(name)) return mode === '--evals';
  return mode === '--full' || (mode === '' && !(name in SLOW));
});

// Many tests start short-lived Node processes against the same source.
using cache = mkdtempDisposableSync(join(tmpdir(), 'skills-test-cache-'));
process.env.NODE_COMPILE_CACHE = cache.path;

if (args.length) {
  const { status, error } = spawnSync(
    process.execPath,
    ['--test', ...args, ...files],
    { stdio: 'inherit' }
  );
  if (error) throw error;
  process.exitCode = status ?? 1;
} else {
  let late = await timed(files, availableParallelism());
  // The files share the machine, so one that is late may only have had busy neighbours.
  if (late.length && process.env.CI) {
    console.error(`Timing again, one file at a time: ${report(late)}.`);
    late = await timed(
      late.map(({ file }) => file),
      1
    );
    if (late.length) process.exitCode = 1;
  }
  if (late.length)
    console.error(
      `Over the ${LIMIT_MS} ms limit for an ordinary test file: ${report(late)}. ` +
        'Make it faster, or list it in SLOW in test/run.ts with a reason.'
    );
}
