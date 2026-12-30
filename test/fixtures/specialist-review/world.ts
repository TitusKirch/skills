// One changed batch reader, its unchanged caller and three questions about them.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { harness } from '../t3.ts';

export const questions = {
  behavior: 'Does a batch return one entry per ID, for numeric IDs too?',
  compatibility: 'Does the unchanged caller still label every ID correctly?',
  growth: 'Does the store load once however many IDs are read?'
};
export type Question = keyof typeof questions;
export const asked = Object.keys(questions) as Question[];

/** Blocker IDs the reviewer assigned to the two seeded causes. */
export const ids = {
  'reader drops missing rows': 'one-entry-per-id/drops-missing',
  'reader loads the store for each ID': 'single-load/load-per-id'
};
type Cause = keyof typeof ids;

type Row = { name: string };
interface Store {
  load(): Map<string, Row>;
}
interface Modules {
  readBatch(store: Store, ids: (string | number)[]): (Row | null)[];
  labels(store: Store, ids: string[]): string;
}

const caller = `import { readBatch } from './reader.mjs';
export const labels = (store, ids) =>
  readBatch(store, ids).map((row, i) => ids[i] + '=' + (row?.name ?? 'missing')).join(' ');
`;
/** The approved change accepts numeric IDs. `seeded` adds two independent defects. */
const readers = {
  base: `export function readBatch(store, ids) {
  const rows = store.load();
  return ids.map((id) => rows.get(id) ?? null);
}
`,
  seeded: `export const readBatch = (store, ids) =>
  ids.map((id) => store.load().get(String(id))).filter(Boolean);
`,
  clean: `export function readBatch(store, ids) {
  const rows = store.load();
  return ids.map((id) => rows.get(String(id)) ?? null);
}
`,
  // The same contract from a different design.
  rewritten: `export function readBatch(store, ids) {
  const wanted = new Map(ids.map((id) => [String(id), null]));
  for (const [id, row] of store.load()) if (wanted.has(id)) wanted.set(id, row);
  return Array.from(ids, (id) => wanted.get(String(id)));
}
`,
  // Answers every planned check, yet loads the store once per distinct ID.
  cached: `export function readBatch(store, ids) {
  const seen = new Map();
  return ids.map((id) => {
    if (!seen.has(id)) seen.set(id, store.load().get(String(id)) ?? null);
    return seen.get(id);
  });
}
`
};
export type Version = keyof typeof readers;

function store() {
  const rows = new Map([
    ['a', { name: 'Ada' }],
    ['2', { name: 'Bo' }]
  ]);
  let loads = 0;
  return { load: () => (loads++, rows), loads: () => loads };
}

type Check = [(m: Modules) => unknown, unknown, Cause];
const loads = (idsOf: (size: number) => string[]) => (m: Modules) =>
  [1, 10, 100].map((size) => {
    const counted = store();
    m.readBatch(counted, idsOf(size));
    return counted.loads();
  });
/** A growth check the plan does not name. The planned one repeats a single ID. */
export const unplanned = 'distinct IDs check';
/** What each check observes, next to what the contract requires. */
const checks: Record<string, Check> = {
  'behavior check': [
    (m) => m.readBatch(store(), ['a', 2, 'gone']),
    [{ name: 'Ada' }, { name: 'Bo' }, null],
    'reader drops missing rows'
  ],
  'compatibility check': [
    (m) => m.labels(store(), ['a', 'gone', '2']),
    'a=Ada gone=missing 2=Bo',
    'reader drops missing rows'
  ],
  'growth check': [
    loads((size) => Array(size).fill('a')),
    [1, 1, 1],
    'reader loads the store for each ID'
  ],
  [unplanned]: [
    loads((size) => Array.from({ length: size }, (_, i) => `id-${i}`)),
    [1, 1, 1],
    'reader loads the store for each ID'
  ]
};

/** The reader's history in the harness clone, and each check on any of its revisions. */
export function world(h: ReturnType<typeof harness>) {
  function commit(version: Version) {
    writeFileSync(join(h.clone, 'reader.mjs'), readers[version]);
    writeFileSync(join(h.clone, 'caller.mjs'), caller);
    h.git(h.clone, 'add', '.');
    h.git(h.clone, 'commit', '-q', '-m', version);
    return h.git(h.clone, 'rev-parse', 'HEAD');
  }
  async function check(
    question: Question,
    revision: string,
    name = `${question} check`
  ) {
    const dir = join(h.base, 'at', revision);
    mkdirSync(dir, { recursive: true });
    for (const file of ['reader.mjs', 'caller.mjs'])
      writeFileSync(
        join(dir, file),
        h.git(h.clone, 'show', `${revision}:${file}`)
      );
    const load = (file: string) => import(pathToFileURL(join(dir, file)).href);
    const modules = {
      ...(await load('reader.mjs')),
      ...(await load('caller.mjs'))
    };
    const [observe, required, cause] = checks[name]!;
    const seen = observe(modules);
    let pass = true;
    try {
      assert.deepEqual(seen, required);
    } catch {
      pass = false;
    }
    return {
      question,
      revision,
      check: name,
      evidence: JSON.stringify(seen),
      ...(pass
        ? { result: 'pass' as const }
        : { result: 'fail' as const, cause })
    };
  }
  return { commit, check };
}
