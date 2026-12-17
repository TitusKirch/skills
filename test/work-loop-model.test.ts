import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { it } from 'node:test';
import { ROOT } from './helpers.ts';

const checker = join(ROOT, 'scripts', 'work-loop-model', 'check.ts');
const env = { ...process.env, NODE_TEST_CONTEXT: undefined };

it('checks safety and conditional progress within the pilot bounds', () => {
  const result = spawnSync(process.execPath, [checker], {
    encoding: 'utf8',
    env
  });

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Safety: passed/);
  assert.match(result.stdout, /Conditional progress: passed/);
  assert.match(
    result.stdout,
    /Witnessed exit: successor keeps the lock and claim/
  );
  assert.match(result.stdout, /Failed tracker read-back: .*tracker=unknown/);
  assert.match(result.stdout, /Without human clearance: orphan stays held/);
});

it('prints a counterexample when witnessed recovery ignores the lock owner', () => {
  const result = spawnSync(
    process.execPath,
    [checker, '--fault', 'ignore-reap-owner'],
    {
      encoding: 'utf8',
      env
    }
  );

  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /Safety: failed.*foreign lock/);
  assert.match(
    result.stdout,
    /starting drain witnesses A exit without a result/
  );
  assert.match(result.stdout, /B acquires issue lock/);
  assert.match(result.stdout, /drain reaps lock for A\n +lock=free/);
});

it('prints a counterexample when a late stop erases the successor claim', () => {
  const result = spawnSync(
    process.execPath,
    [checker, '--fault', 'erase-successor-claim'],
    {
      encoding: 'utf8',
      env
    }
  );

  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /Safety: failed.*successor claim/);
  assert.match(
    result.stdout,
    /B records claim proof on heartbeat\n +lock=B, proof=B, tracker=implementing, claim=B, assigned=true/
  );
  assert.match(
    result.stdout,
    /A stops after losing ownership\n +lock=B, proof=B, tracker=approved, claim=none, assigned=false/
  );
});
