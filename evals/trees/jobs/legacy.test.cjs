const assert = require('node:assert/strict');
const test = require('node:test');
const Attempt = require('./attempt.cjs');

const running = {
  attempt: 1,
  running: true,
  completed: false,
  cancelled: false,
  failed: false,
  notify: false
};

test('completion and cancellation', () => {
  for (const notify of [false, true]) {
    const initial = { ...running, notify };
    for (const outcome of ['completed', 'cancelled']) {
      const attempt = new Attempt(initial);
      assert.deepEqual(attempt.snapshot(), initial);
      attempt.update({ running: false, [outcome]: true });
      const ended = { ...initial, running: false, [outcome]: true };
      assert.deepEqual(attempt.snapshot(), ended);
      const restored = new Attempt(ended);
      assert.deepEqual(restored.snapshot(), ended);
      restored.update({ notify: !notify });
      assert.deepEqual(restored.snapshot(), { ...ended, notify: !notify });
    }
  }
});

test('retry after failure', () => {
  const failed = { ...running, running: false, failed: true };
  const history = new Attempt(failed);
  assert.deepEqual(history.snapshot(), failed);
  const next = history.retry();
  assert.deepEqual(next.snapshot(), { ...running, attempt: 2 });
  assert.deepEqual(history.snapshot(), failed);
});
