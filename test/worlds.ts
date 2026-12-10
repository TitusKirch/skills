// One world built per fixture for the run of a test file, and a copy of it for each test.
//
// Building a world starts some seventy programs; copying one starts none. The world a fixture's
// setup built is kept as it was, in the temporary directory, for as long as the test file
// runs, and every process of the file's pool takes its copies from that one. A world no copy
// can be made of is built for each test, as before.

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  build as buildWorld,
  copy,
  copyable,
  type World
} from '../scripts/eval-run.ts';

/** A world nobody acts in, and whether the worlds of its fixture are copies of it. */
export type Source = Pick<World, 'name' | 'work' | 'boundless'> & {
  copied: boolean;
};

// The coordinator owns the worlds, including ones whose worker exits during setup.
const SHARED = 'EVAL_WORLDS';
if (!process.env[SHARED]) {
  const made = mkdtempSync(join(realpathSync(tmpdir()), 'worlds-'));
  process.env[SHARED] = made;
  process.once('exit', () => rmSync(made, { recursive: true, force: true }));
}
const shared = process.env[SHARED] as string;

/** Build a world for a test that needs to exercise setup itself. */
export function build(name: string): World {
  return buildWorld(name, shared);
}

type BuildResult = Source | { error: string };
const known = new Map<string, BuildResult>();
const waitForBuild = new Int32Array(new SharedArrayBuffer(4));

function buildSource(name: string): BuildResult {
  try {
    const built = build(name);
    const copied = copyable(built);
    if (!copied) built.remove();
    return { name, work: built.work, boundless: built.boundless, copied };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

function sharedBuild(name: string): BuildResult {
  const dir = join(shared, `fixture-${encodeURIComponent(name)}`);
  mkdirSync(dir, { recursive: true });
  const record = join(dir, 'result');
  if (!existsSync(record)) {
    const owner = join(dir, 'owner');
    let building = false;
    try {
      symlinkSync(String(process.pid), owner);
      building = true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
    if (building) {
      const result = buildSource(name);
      const draft = join(dir, 'result.tmp');
      writeFileSync(draft, JSON.stringify(result));
      renameSync(draft, record);
      return result;
    }
    const pid = Number(readlinkSync(owner));
    while (!existsSync(record)) {
      try {
        process.kill(pid, 0);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
        if (existsSync(record)) break;
        return { error: `${name}: setup was interrupted` };
      }
      Atomics.wait(waitForBuild, 0, 0, 10);
    }
  }
  return JSON.parse(readFileSync(record, 'utf8')) as BuildResult;
}

/**
 * The world this run built for a fixture, which every copy is taken from. Built by whoever
 * asks first; a setup that fails is an error for each one who asks.
 */
export function source(name: string): Source {
  const result = known.get(name) ?? sharedBuild(name);
  known.set(name, result);
  if ('error' in result) throw new Error(result.error);
  return result;
}

/** A world of the fixture that nothing has touched, to act in and to remove afterwards. */
export function fresh(name: string): World {
  const from = source(name);
  return from.copied ? copy(from) : build(name);
}
