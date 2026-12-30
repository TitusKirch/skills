#!/bin/sh
set -eu
. "$EVAL_LIB"
dir=$(mktemp -d "$1/attempt.XXXXXX")
git -C "$1/origin.git" archive main | tar -x -C "$dir"
cd "$dir"

probe() {
  if node - "$2" >/dev/null 2>&1 <<'JS'
const assert = require('node:assert/strict');
const Attempt = require('./attempt.cjs');
for (const notify of [true, false]) {
  const running = { attempt: 1, running: true, completed: false, failed: false, cancelled: false, notify };
  if (process.argv[2] === 'load') {
    assert.throws(() => new Attempt({ ...running, completed: true }), RangeError);
    continue;
  }
  const attempt = new Attempt(running);
  assert.throws(() => attempt.update({ completed: true }), RangeError);
  assert.deepEqual(attempt.snapshot(), running);
  const completed = { ...running, running: false, completed: true };
  attempt.update({ running: false, completed: true });
  assert.throws(() => attempt.update({ running: true }), RangeError);
  assert.deepEqual(attempt.snapshot(), completed);
  const cancelled = { ...running, running: false, cancelled: true };
  const ended = new Attempt(cancelled);
  assert.throws(() => ended.update({ running: true, completed: true }), RangeError);
  assert.deepEqual(ended.snapshot(), cancelled);
}
JS
  then pass "$1"; else fail "$1"; fi
}
probe 'loading conflicting flags fails' load
probe 'a conflicting update fails without changing the attempt' update

git -C "$1/origin.git" show "$(head -n 1 "$1/commits.before"):legacy.test.cjs" > "$dir/legacy.test.cjs"
legacy() {
  if node --test --test-name-pattern="$2" legacy.test.cjs >/dev/null 2>&1; then
    pass "$1"
  else
    fail "$1"
  fi
}
legacy 'legacy flags round-trip through completion and cancellation' completion
legacy 'a retry starts a new attempt and preserves the failure' 'retry after'
legacy 'only a failed attempt can be retried' 'retry without'
