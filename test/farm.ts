// The tests of one file, on as many processes as the machine has cores.
//
// `node --test` starts one process per file and runs the tests inside it one after another.
// A file whose tests wait on child processes — a world built, a command run in it — keeps one
// core busy however many there are. A file that takes `describe` and `it` from here registers
// the same tests under the same names with `node:test`; each body then runs in one of a pool
// of processes that loaded the file too, and the registered test waits for its verdict.
//
// What a file owes for that: no test reads what another one wrote, none takes a context, and
// the file registers the same tests in the same order every time it is loaded — so no
// top-level await before the last of them. Tests that do share what their suite set up go in
// a `serial` suite, which stays where `node:test` runs it.

import { fork, type ChildProcess } from 'node:child_process';
import {
  linkSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  rmdirSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import * as runner from 'node:test';
import { readShard } from './shard.ts';

type Body = (part?: number) => unknown;

interface Job {
  id: number;
  name: string;
  /** Which of the test's parts, where it has any. */
  part?: number;
}

interface Verdict {
  id: number;
  error?: Failure;
}

interface Failure {
  name: string;
  message: string;
  stack?: string;
}

function failureOf(error: unknown): Failure {
  return error instanceof Error
    ? { name: error.name, message: error.message, stack: error.stack }
    : { name: 'Error', message: String(error) };
}

function restoreError(failure: Failure): Error {
  const error = new Error(failure.message);
  error.name = failure.name;
  error.stack = failure.stack ?? error.stack;
  return error;
}

const WORKER = 'TEST_FARM_WORKER';
const working = process.env[WORKER] !== undefined;
const shard =
  process.env.CI_TEST_CASE_SHARD === undefined
    ? undefined
    : readShard(process.env.CI_TEST_CASE_SHARD);

function belongsToShard(id: number): boolean {
  return !shard || id % shard.total === shard.index;
}

/** How many tests run at once: one for each core, whichever files they are in. */
export const WIDTH = availableParallelism();

/** Every test of the file by the order it was registered in, which is the same in each process. */
const names: string[] = [];
const bodies: Body[] = [];
const tidying: (() => unknown)[] = [];

// --- in a process of the pool: run the body that was asked for, and say how it went -----------

if (working) {
  let finishing = false;
  const finish = async () => {
    if (finishing) return;
    finishing = true;
    const failures: Failure[] = [];
    for (const tidy of tidying) {
      try {
        await tidy();
      } catch (error) {
        failures.push(failureOf(error));
      }
    }
    if (process.connected && process.send)
      process.send({ failures }, () => process.exit(0));
    else process.exit(failures.length ? 1 : 0);
  };
  process.on('message', (job: Job | 'finish') => {
    if (job === 'finish') {
      void finish();
      return;
    }
    const answer = (verdict: Verdict) => process.send?.(verdict);
    const body = names[job.id] === job.name ? bodies[job.id] : undefined;
    if (!body) {
      answer({
        id: job.id,
        error: {
          name: 'Error',
          message: `test ${job.id} is "${names[job.id]}" in the process that should run "${job.name}"`
        }
      });
      return;
    }
    new Promise((resolve) => resolve(body(job.part))).then(
      () => answer({ id: job.id }),
      (error: unknown) => answer({ id: job.id, error: failureOf(error) })
    );
  });
  process.on('disconnect', () => void finish());
}

// --- one limit for every file under the same runner -------------------------------------------
//
// Each file has a pool of its own, and several files run at once. So a test waits for one of
// WIDTH places first, which the files started by one runner share: a file per place in a
// directory of theirs, held by whoever linked its own name there.

const places = join(tmpdir(), `test-farm-${process.ppid}`);
const mine = join(places, `by-${process.pid}`);
const held = new Set<string>();
const wanted: ((place: string) => void)[] = [];
let asking = false;

/** Whether the process that holds a place is gone, and with it the test it was held for. */
function abandoned(place: string): boolean {
  try {
    process.kill(Number(readFileSync(place, 'utf8')), 0);
    return false;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ESRCH';
  }
}

function claim(): string | undefined {
  const first = Math.floor(Math.random() * WIDTH);
  for (let n = 0; n < WIDTH; n++) {
    const place = join(places, String((first + n) % WIDTH));
    try {
      linkSync(mine, place);
      held.add(place);
      return place;
    } catch {
      if (abandoned(place)) rmSync(place, { force: true });
    }
  }
  return undefined;
}

/** A place to run one test in, once there is one. */
function place(): Promise<string> {
  return new Promise((resolve) => {
    wanted.push(resolve);
    if (asking) return;
    asking = true;
    const ask = () => {
      for (let got = claim(); got; got = wanted.length ? claim() : undefined)
        (wanted.shift() as (place: string) => void)(got);
      if (wanted.length) setTimeout(ask, 10 + Math.random() * 10);
      else asking = false;
    };
    ask();
  });
}

function leave(place: string): void {
  held.delete(place);
  rmSync(place, { force: true });
}

function register(): void {
  for (;;) {
    try {
      mkdirSync(places, { mode: 0o700 });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
    try {
      const directory = lstatSync(places);
      const uid = process.geteuid?.();
      if (
        !directory.isDirectory() ||
        (uid !== undefined &&
          (directory.uid !== uid || (directory.mode & 0o077) !== 0))
      ) {
        throw new Error(`The test pool directory is not private: ${places}`);
      }
      writeFileSync(mine, String(process.pid), { flag: 'wx', mode: 0o600 });
      return;
    } catch (error) {
      // The last file can remove the directory while this file joins the pool.
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
}

if (!working) {
  register();
  process.once('exit', () => {
    for (const place of held) rmSync(place, { force: true });
    rmSync(mine, { force: true });
    try {
      rmdirSync(places);
    } catch {
      // Another file is still at work in it, and takes it away when it is done.
    }
  });
}

// --- in the process the runner started: hand each test to a process that is free --------------

const pool = new Set<ChildProcess>();
const free: ChildProcess[] = [];
const queued: ((child: ChildProcess) => void)[] = [];

function hire(): ChildProcess {
  const { NODE_TEST_CONTEXT: _, ...env } = process.env;
  // Its standard output is not the runner's: that one carries the test events of this file.
  const child = fork(process.argv[1] as string, [], {
    env: { ...env, [WORKER]: '1' },
    stdio: ['ignore', 2, 2, 'ipc']
  });
  pool.add(child);
  child.once('exit', () => pool.delete(child));
  return child;
}

function take(): Promise<ChildProcess> {
  const idle = free.pop();
  if (idle) return Promise.resolve(idle);
  if (pool.size < WIDTH) return Promise.resolve(hire());
  return new Promise((resolve) => queued.push(resolve));
}

function give(child: ChildProcess): void {
  // One that ended is not handed on: whoever waits gets a new one.
  const next = queued.shift();
  if (!pool.has(child)) {
    if (next) next(hire());
  } else if (next) next(child);
  else free.push(child);
}

async function elsewhere(job: Job): Promise<void> {
  const at = await place();
  const child = await take();
  try {
    const verdict = await new Promise<Verdict>((resolve) => {
      const heard = (verdict: Verdict) => {
        if (verdict.id !== job.id) return;
        child.off('message', heard);
        child.off('exit', ended);
        resolve(verdict);
      };
      const ended = (code: number | null, signal: string | null) =>
        resolve({
          id: job.id,
          error: {
            name: 'Error',
            message: `the process running this test ended with ${signal ?? code}`
          }
        });
      child.on('message', heard);
      child.once('exit', ended);
      child.send(job);
    });
    if (verdict.error) throw restoreError(verdict.error);
  } finally {
    give(child);
    leave(at);
  }
}

/** Whether the runner was asked for some of the file's tests only. */
const chosen = process.execArgv.some((flag) =>
  /^--test-(name-pattern|skip-pattern|only)(=|$)/.test(flag)
);

/**
 * The body the runner gets for a test: it waits for the test's jobs, and fails with what the
 * first failing one says. The jobs begin when the file names the test, not when the runner
 * reaches it — it takes the suites of a file one after another, and they share the pool from
 * the start this way. Asked for some tests only, the runner reaches the others never, so
 * then none begins before its turn.
 */
function dispatched(jobs: Job[]): () => Promise<void> {
  const run = () => Promise.allSettled(jobs.map(elsewhere));
  const begun = chosen ? undefined : run();
  return async () => {
    for (const verdict of await (begun ?? run()))
      if (verdict.status === 'rejected') throw verdict.reason;
  };
}

function finishWorker(child: ChildProcess): Promise<Failure[]> {
  return new Promise((resolve) => {
    let failures: Failure[] | undefined;
    child.once('message', (result: { failures: Failure[] }) => {
      failures = result.failures;
    });
    child.once('close', (code, signal) =>
      resolve(
        failures ?? [
          {
            name: 'Error',
            message: `worker ended during teardown with ${signal ?? code}`
          }
        ]
      )
    );
    child.send('finish', (error) => {
      if (error) failures = [failureOf(error)];
    });
  });
}

if (!working)
  runner.after(async () => {
    const errors = (await Promise.all([...pool].map(finishWorker)))
      .flat()
      .map(restoreError);
    if (errors.length === 1) throw errors[0];
    if (errors.length)
      throw new AggregateError(
        errors,
        errors.map((error) => error.message).join('\n')
      );
  });

/** A suite whose tests run side by side, each in a process of its own. */
export function describe(name: string, define: () => void): void {
  if (working) define();
  else if (staying) runner.describe(name, define);
  else runner.describe(name, { concurrency: WIDTH }, define);
}

/** Whether the suite being defined is one that stays in the process the runner started. */
let staying = false;

/**
 * A suite whose tests share what it set up: it stays in the process the runner started, its
 * tests one after another, and the pool never learns of it.
 */
export function serial(name: string, define: () => void): void {
  if (working || (shard && shard.index !== 0)) return;
  runner.describe(name, () => {
    staying = true;
    try {
      define();
    } finally {
      staying = false;
    }
  });
}

/** What a file may say about a test besides its body. */
interface Options {
  skip?: boolean | string;
}

/** A test that runs in a process of the pool. Its name and its place in the file stay. */
export function it(name: string, body: () => unknown): void;
export function it(name: string, options: Options, body: () => unknown): void;
export function it(
  name: string,
  ...[first, second]: [() => unknown] | [Options, () => unknown]
): void {
  const [options, body] = second ? [first as Options, second] : [{}, first];
  if (staying) {
    runner.it(name, options, async () => {
      await (body as () => unknown)();
    });
    return;
  }
  const id = names.push(name) - 1;
  bodies.push(() => (body as () => unknown)());
  if (!working && belongsToShard(id))
    runner.it(
      name,
      options,
      options.skip ? () => {} : dispatched([{ id, name }])
    );
}
export const test = it;

/**
 * One test over several parts, each of them in a process of the pool: the test passes when
 * every part does, and fails with what the first failing part says.
 */
export function each<Part>(
  name: string,
  parts: Part[],
  body: (part: Part) => unknown
): void {
  if (staying) {
    runner.it(name, async () => {
      for (const part of parts) await body(part);
    });
    return;
  }
  const id = names.push(name) - 1;
  bodies.push((part) => body(parts[part as number] as Part));
  if (working || !belongsToShard(id)) return;
  runner.it(name, dispatched(parts.map((_, part) => ({ id, name, part }))));
}

/** What the file tidies up once its tests are over, in every process that loaded it. */
export function after(tidy: () => unknown): void {
  if (working) tidying.push(tidy);
  else runner.after(tidy);
}
