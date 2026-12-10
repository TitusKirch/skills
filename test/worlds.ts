// One world built per fixture for the run of a test file, and a copy of it for each test.
//
// Building a world starts some seventy programs; copying one starts none. The world a fixture's
// setup built is kept as it was, in the temporary directory, for as long as the test file
// runs, and every process of the file's pool takes its copies from that one. A world no copy
// can be made of is built for each test, as before.

import {
  existsSync,
  linkSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, copy, copyable, type World } from '../scripts/eval-run.ts';

/** A world nobody acts in, and whether the worlds of its fixture are copies of it. */
export type Source = Pick<World, 'name' | 'work' | 'boundless'> & {
  copied: boolean;
};

// The first process to load the file makes the directory the others find the built worlds
// through, and takes it away again; they learn of it from their environment.
const SHARED = 'EVAL_WORLDS';
if (!process.env[SHARED]) {
  const made = mkdtempSync(join(realpathSync(tmpdir()), 'worlds-'));
  process.env[SHARED] = made;
  process.once('exit', () => rmSync(made, { recursive: true, force: true }));
}
const shared = process.env[SHARED] as string;

const known = new Map<string, Source>();

/**
 * The world this run built for a fixture, which every copy is taken from. Built by whoever
 * asks first; a setup that fails is an error for each one who asks.
 */
export function source(name: string): Source {
  const held = known.get(name);
  if (held && (!held.copied || existsSync(held.work))) return held;
  const record = join(shared, encodeURIComponent(name));
  for (;;) {
    if (existsSync(record)) {
      const found = JSON.parse(readFileSync(record, 'utf8')) as Source;
      // Its builder may have ended early and taken it along.
      if (!found.copied || existsSync(found.work)) {
        known.set(name, found);
        return found;
      }
      rmSync(record, { force: true });
    }
    const built = build(name);
    const mine: Source = {
      name,
      work: built.work,
      boundless: built.boundless,
      copied: copyable(built)
    };
    // Whole or not at all, and only for the first: a second one built at the same moment goes.
    const draft = `${record}.${process.pid}`;
    writeFileSync(draft, JSON.stringify(mine));
    try {
      linkSync(draft, record);
    } catch {
      built.remove();
      continue;
    } finally {
      rmSync(draft, { force: true });
    }
    // The one world of a fixture that cannot be copied has no further use.
    if (!mine.copied) built.remove();
  }
}

/** A world of the fixture that nothing has touched, to act in and to remove afterwards. */
export function fresh(name: string): World {
  const from = source(name);
  return from.copied ? copy(from) : build(name);
}
