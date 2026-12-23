// A supervisor's last message is evidence only after binding it to this visit.
// Exercise the same JSON boundary for all reports, including truncated input.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { ROOT } from './helpers.ts';

const tool = join(ROOT, 'skills/work/supervise-repo/templates/visit.py');
const ids = {
  repo: 'github:o/r',
  workspace: 'run',
  supervisor: 'visit',
  task: 't'
};
const used = { starts: 3, seconds: 100, upkeep: 0 };
const limits = { starts: 4, seconds: 600 };
const entry = {
  ...ids,
  used,
  limits,
  deadline: Math.floor(Date.now() / 1000) + 3600
};
const base = {
  ...ids,
  v: 1,
  outcome: 'quiet',
  complete: true,
  reason: 'checked all pages',
  remaining: [],
  active: [],
  unresolved: [],
  decisions: [],
  approvals: 2,
  evidence: ['receipt'],
  accepted: [],
  merged: [],
  queued: [],
  unpublished: [],
  used
};
const remaining = ['#44'];
const call = (input: string) =>
  spawnSync('python3', ['-I', tool, 'result'], { input, encoding: 'utf8' });
const invoke = (
  change: object,
  expected: typeof entry & { turn?: string; trackerDenied?: boolean } = entry
) => call(JSON.stringify({ entry: expected, result: { ...base, ...change } }));

describe('one supervisor result per attempt', () => {
  it('requires the reported charge to match the admitted purpose and retains a denied tracker', () => {
    const known = { ...entry, turn: 'upkeep', trackerDenied: true };
    const step = { ...used, upkeep: 1 };
    const wait = {
      outcome: 'blocked',
      remaining,
      decisions: ['permission denied']
    };
    assert.notEqual(invoke({ used: step }, known).status, 0);
    assert.notEqual(
      invoke({ ...wait, used: { ...used, starts: 4 } }, known).status,
      0
    );
    assert.equal(invoke({ ...wait, used: step }, known).status, 0);
    assert.notEqual(
      invoke({ used: step }, { ...entry, turn: 'review' }).status,
      0
    );
  });
  it('distinguishes a first approval, a named wait, a yield and every terminal outcome', () => {
    for (const change of [
      {},
      { assignment: 'a'.repeat(24) },
      { outcome: 'blocked', remaining, decisions: ['#44 needs permission'] },
      { outcome: 'yield', remaining, used: { ...used, starts: 4 } },
      { outcome: 'limit', remaining, used: { ...used, starts: 4 } },
      { outcome: 'error', complete: false, unresolved: ['write'] },
      { outcome: 'cancelled', active: ['live'] },
      { outcome: 'skipped' }
    ]) {
      const r = invoke(change);
      assert.equal(r.status, 0, r.stderr);
      assert.deepEqual(JSON.parse(r.stdout), { ...base, ...change });
    }
  });

  it('rejects missing, stale, malformed and contradictory replies', () => {
    const json = JSON.stringify({ entry, result: base });
    for (const text of [
      '',
      '{',
      '{}',
      json + json,
      json.replace('"v":1', '"v":2,"v":1')
    ]) {
      assert.notEqual(call(text).status, 0);
    }
    for (const change of [
      ...Object.keys(ids).map((key) => ({ [key]: 'foreign' })),
      { v: 2 },
      { v: true },
      { active: ['worker'] },
      { unresolved: ['charge'] },
      { complete: false },
      { complete: 1 },
      { evidence: [] },
      { approvals: -1 },
      { remaining },
      { decisions: ['permission'] },
      { queued: ['#44'] },
      { merged: ['#44'], queued: ['#44'], outcome: 'error' },
      { reason: ' ' },
      { outcome: 'unknown' },
      { outcome: 'skipped', merged: ['#44'] },
      { outcome: 'blocked', remaining },
      { outcome: 'yield', remaining },
      { outcome: 'limit', remaining },
      { used: { ...used, starts: 2 } },
      { used: { ...used, seconds: 99 } },
      { used: { ...used, starts: 4, upkeep: 1 } },
      { used: { ...used, upkeep: 2 } },
      { used: { ...used, upkeep: true } },
      { used: { ...used, starts: 5 } },
      { outcome: 'skipped', used: { ...used, starts: 4 } }
    ]) {
      const r = invoke(change);
      assert.notEqual(r.status, 0, JSON.stringify(change));
      assert.equal(r.stdout, '');
      assert.match(r.stderr, /Unknown visit/);
    }
  });

  it('yields after the first review so preflight can check that station’s cap', () => {
    const first = {
      ...entry,
      used: { ...used, starts: 0 },
      limits: { ...limits, starts: 10 }
    };
    const turn = { remaining, used: { ...used, starts: 1 } };
    assert.equal(invoke({ ...turn, outcome: 'yield' }, first).status, 0);
    assert.notEqual(invoke({ ...turn, outcome: 'limit' }, first).status, 0);
  });

  it('permits one due step on an exhausted allowance while preserving the original time limit', () => {
    const exhausted = { ...entry, used: { ...used, starts: 4 } };
    const step = { used: { ...exhausted.used, upkeep: 1 } };
    assert.equal(invoke(step, exhausted).status, 0);
    const late = { ...exhausted, started: exhausted.deadline };
    assert.notEqual(invoke(step, late).status, 0);
    assert.notEqual(
      invoke({ ...step, used: { ...step.used, starts: 5 } }, exhausted).status,
      0
    );
    assert.notEqual(
      invoke(step, { ...exhausted, limits: { ...limits, seconds: 100 } })
        .status,
      0
    );
    assert.equal(
      invoke({ outcome: 'limit', remaining }, { ...entry, deadline: 1 }).status,
      0
    );
  });
});
