import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  compareCatalog,
  compareRuns,
  compareSelections,
  prompts
} from '../scripts/discovery.ts';

const before = { file: 'Öffnen', edit: 'Edit' };
const after = { file: 'Open', edit: 'Edit' };

test('counts UTF-8 description values only', () => {
  assert.deepEqual(compareCatalog(before, after), {
    before: 11,
    after: 8,
    delta: { file: -3, edit: 0 }
  });
});

test('dropping a skill cannot buy a smaller catalog', () => {
  assert.throws(() => compareCatalog(before, { file: 'Open' }), /inventory/);
});

const correct = prompts.map(([language, prompt, expected]) => ({
  language,
  prompt,
  first: expected[0] as string | null
}));

test('a German improvement cannot offset a new English wrong neighbor', () => {
  const base = correct.with(1, { ...correct[1]!, first: 'refine-issue' });
  const candidate = correct.with(0, { ...correct[0]!, first: 'refine-issue' });
  const result = compareSelections(base, candidate);
  assert.equal(result.passed, false);
  assert.deepEqual(
    result.rows
      .filter((row) => row.changed)
      .map((row) => [row.language, row.regression]),
    [
      ['en', true],
      ['de', false]
    ]
  );
});

test('missing startup usage stays unverified even with perfect selections', () => {
  assert.equal(compareSelections(correct, correct).startup, null);
});

test('rejects truncated captures and changed client settings', () => {
  const run = {
    settings: 'client v1, model A, cold',
    catalog: before,
    observations: correct
  };
  const next = { ...run, catalog: after };
  assert.throws(
    () =>
      compareRuns(before, after, run, {
        ...next,
        catalog: { ...after, file: 'Op' }
      }),
    /catalog/
  );
  assert.throws(
    () => compareRuns(before, after, run, { ...next, settings: 'warm' }),
    /settings/
  );
});
