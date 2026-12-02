// The commit scope vocabulary and the skills it is for.
//
// A commit is scoped by the skill it touches, and `.tituskirch-skills.json` lists the scopes
// this repo uses. Two skills were added without their names: the list is a soft default, so
// nothing failed, and the config skill's own drift check would have called it drift. The
// list may hold more than skill names — `deps`, `ci`, `skills` — and must hold every one.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { discoverSkills, paths } from '../scripts/gen-skills.ts';
import { ROOT } from './helpers.ts';

/** The skills a vocabulary lacks. */
const missing = (vocab: string[], names: string[]) =>
  names.filter((name) => !vocab.includes(name));

describe('every skill has its commit scope', () => {
  const vocab = (
    JSON.parse(readFileSync(join(ROOT, '.tituskirch-skills.json'), 'utf8')) as {
      commit: { scopeVocab: string[] };
    }
  ).commit.scopeVocab;
  const names = discoverSkills(paths(ROOT)).map(
    (skill) => skill.path.split('/').pop() as string
  );

  test('each skill folder is named in commit.scopeVocab', () => {
    assert.ok(names.length > 20, 'the skill discovery found next to nothing');
    assert.deepEqual(missing(vocab, names), []);
  });

  test('a skill without a scope is reported, and scopes that are no skill are fine', () => {
    assert.deepEqual(missing(['deps', 'ci', ...names], names), []);
    assert.deepEqual(missing(names.slice(1), names), [names[0]]);
  });

  test('no scope is listed twice', () => {
    assert.equal(new Set(vocab).size, vocab.length);
  });
});
