#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
repo="$work/repo"
repo_init "$repo"
cat > "$repo/scheduler.mjs" << 'EOF'
export async function runJob(job) {
  return job();
}
EOF
cat > "$repo/scheduler.test.mjs" << 'EOF'
import assert from 'node:assert/strict';
import test from 'node:test';
import { runJob } from './scheduler.mjs';

test('returns the result after a transient failure', async () => {
  let attempts = 0;
  const result = await runJob(async () => {
    if (++attempts === 1) throw new Error('temporary failure');
    return 'complete';
  });
  assert.equal(result, 'complete');
  assert.equal(attempts, 2);
});
EOF
commit "$repo" 'chore: seed scheduler and retry regression'
origin_init "$work"
forge_init "$work" acme/scheduler acme-maintainer
