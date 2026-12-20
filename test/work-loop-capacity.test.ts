import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ROOT } from './helpers.ts';

test(
  'full implement and review gates share one FIFO slot across repositories',
  { timeout: 30000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'capacity-'));
    const config = join(dir, 'config');
    mkdirSync(join(config, 'tituskirch-skills'), { recursive: true });
    writeFileSync(
      join(config, 'tituskirch-skills/config.yaml'),
      'fullGate:\n  slots: 1\n  wait: 12\n'
    );
    const env = {
      ...process.env,
      XDG_CONFIG_HOME: config,
      XDG_RUNTIME_DIR: dir
    };
    const events: string[] = [];
    const children: ReturnType<typeof spawn>[] = [];

    function start(
      station: string,
      issue: number,
      verify: string,
      expected = 0,
      branch?: string
    ) {
      const cwd = join(dir, String(issue));
      mkdirSync(cwd);
      execFileSync('git', ['init', '-q', cwd], { env });
      const run = '123-42-abc';
      execFileSync(
        'sh',
        [
          join(ROOT, 'scripts/worklock.sh'),
          'acquire',
          `${station}:${issue}`,
          run
        ],
        { cwd, env }
      );
      if (station === 'implement') {
        execFileSync(
          'sh',
          [join(ROOT, 'scripts/worklock.sh'), 'acquire', 'tree', run],
          { cwd, env }
        );
      }
      const worklock = (...args: string[]) =>
        execFileSync('sh', [join(ROOT, 'scripts/worklock.sh'), ...args], {
          cwd,
          env
        });
      if (branch) worklock('acquire', `push:${branch}`, '123-43-def', '99');
      const child = spawn(
        'sh',
        [
          join(ROOT, 'scripts/work-loop.sh'),
          'full-gate',
          station,
          run,
          String(issue),
          ...(branch ? ['--branch', branch] : []),
          '--',
          'sh',
          '-c',
          verify
        ],
        { cwd, env }
      );
      children.push(child);
      let stderr = '';
      const ready = new Promise<void>((resolve, reject) => {
        child.stderr.on('data', (data) => {
          stderr += data;
          if (
            stderr.includes(
              branch ? 'full-gate: waiting on a push' : 'full-gate: waiting'
            )
          )
            resolve();
        });
        child.stdout.on('data', (data) => {
          for (const value of String(data).trim().split('\n')) {
            events.push(value);
            if (value === 'start') resolve();
          }
        });
        child.on('close', (code) => {
          if (code !== expected)
            reject(new Error(`gate exited ${code}: ${stderr}`));
        });
      });
      return {
        child,
        ready,
        done: once(child, 'close'),
        log: () => stderr,
        releasePush: () => worklock('release', `push:${branch}`, '123-43-def'),
        releaseGate: () => worklock('release', `gate:${branch}`, run)
      };
    }

    try {
      const implement = start(
        'implement',
        1,
        'echo start; read -r line; echo implement'
      );
      await implement.ready;
      const cancelled = start('review', 4, 'echo should-not-run', 75);
      await cancelled.ready;
      cancelled.child.kill('SIGTERM');
      assert.equal((await cancelled.done)[0], 75);
      assert.match(cancelled.log(), /deferred: cancelled/);
      const review = start('review', 2, 'echo review');
      await review.ready;
      const next = start('implement', 3, 'echo next');
      await next.ready;
      assert.deepEqual(events, ['start']);
      implement.child.stdin.end('release\n');
      for (const job of [implement, review, next]) {
        assert.equal((await job.done)[0], 0);
        assert.match(job.log(), /Verification phase .* checking /);
        assert.match(job.log(), /Full local gate .* exit 0/);
      }
      assert.deepEqual(events, ['start', 'implement', 'review', 'next']);
      const wait = review.log().match(/capacity-wait (\S+) (\S+)/);
      assert.ok(wait?.[1] && wait[2]);
      const waitedMs = Date.parse(wait[2]) - Date.parse(wait[1]);
      assert.ok(waitedMs > 0);
      t.diagnostic(`capacity fixture: second worker waited ${waitedMs} ms`);

      const shared = start('review', 5, 'echo shared-review', 0, 'main');
      await shared.ready;
      const unrelated = start('implement', 6, 'echo unrelated');
      assert.equal((await unrelated.done)[0], 0);
      assert.equal(events.at(-1), 'unrelated');
      shared.releasePush();
      assert.equal((await shared.done)[0], 0);
      assert.match(shared.log(), /Verification phase .* branch-wait /);
      assert.equal(events.at(-1), 'shared-review');
      shared.releaseGate();

      writeFileSync(
        join(config, 'tituskirch-skills/config.yaml'),
        'fullGate:\n  slots: 1\n  wait: 2\n'
      );
      const timed = start('review', 7, 'echo should-not-run', 75, 'main');
      assert.equal((await timed.done)[0], 75);
      assert.match(timed.log(), /deferred: admission deadline expired/);
      assert.ok(!events.includes('should-not-run'));
      timed.releasePush();
    } finally {
      for (const child of children) child.kill();
      rmSync(dir, { recursive: true, force: true });
    }
  }
);

test('protected landing submits a batch without waiting for each merge and reconciles a retry', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'landing-'));
  const head = 'a'.repeat(40);
  const input = JSON.stringify(
    [1, 2, 3].map((pr) => ({
      pr,
      issue: pr + 10,
      head,
      acceptedLabel: 'ai: accepted'
    }))
  );
  const env = {
    ...process.env,
    PATH: `${dir}:${process.env.PATH}`,
    LANDING_FIXTURE: dir
  };
  try {
    writeFileSync(
      join(dir, 'gh'),
      `#!/usr/bin/env python3
import json, os, sys
from pathlib import Path
root = Path(os.environ["LANDING_FIXTURE"])
endpoint, *args = sys.argv[4:]
def row(**kw): print(json.dumps(kw))
if endpoint.endswith("/rules/branches/main"):
    print(json.dumps([{"type":"merge_queue"},{"type":"required_status_checks",
        "parameters":{"required_status_checks":[{"context":"combined"}]}}]))
elif "/issues/" in endpoint:
    row(state="open", labels=[{"name":"ai: accepted"}])
elif "/pulls/" in endpoint:
    n = int(endpoint.split("/")[-1])
    merged_at = (root / "merged").read_text() if n == 1 and (root / "merged").exists() else None
    row(number=n, state="closed" if merged_at else "open", draft=False,
        merged=bool(merged_at), merged_at=merged_at, node_id=f"PR{n}",
        head={"sha": ("b" if n == 3 else "a")*40, "repo":{"full_name":"octo/repo"}},
        base={"ref":"main", "repo":{"full_name":"octo/repo"}})
else:
    node = next(a[3:] for a in args if a.startswith("id="))
    queued = root / node
    if "enqueuePullRequest" in args[1]:
        assert "sha=" + "a"*40 in args
        with (root / "submissions").open("a") as log:
            log.write(node + "\\n")
        queued.touch()
        row(data={"enqueuePullRequest":{"mergeQueueEntry":{"id":node}}})
    else:
        row(data={"node":{"mergeQueueEntry":{"id":node} if queued.exists() else None}})
`,
      { mode: 0o755 }
    );
    const run = () =>
      execFileSync(
        'sh',
        [
          join(ROOT, 'scripts/work-loop.sh'),
          'landing-enqueue',
          '--confirmed',
          'github.com/octo/repo',
          'main'
        ],
        { cwd: dir, env, input, encoding: 'utf8' }
      )
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line));
    const first = run();
    assert.deepEqual(
      first.map((row) => row.state),
      ['queued', 'queued', 'refused']
    );
    assert.ok(
      Date.parse(first[0].submittedAt) <= Date.parse(first[1].submittedAt)
    );
    const mergedAt = new Date().toISOString();
    writeFileSync(join(dir, 'merged'), mergedAt);
    const retry = run();
    assert.deepEqual(
      retry.map((row) => row.state),
      ['merged', 'queued', 'refused']
    );
    const landingMs =
      Date.parse(retry[0].mergedAt) - Date.parse(first[0].submittedAt);
    assert.ok(landingMs >= 0);
    t.diagnostic(
      `protected landing fixture: first submission to observed merge ${landingMs} ms`
    );
    assert.equal(readFileSync(join(dir, 'submissions'), 'utf8'), 'PR1\nPR2\n');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
