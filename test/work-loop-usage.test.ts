import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ROOT } from './helpers.ts';

const script = join(ROOT, 'scripts/work-loop.sh');
const issue = 'github:test/repo#1';
const run = '1797662521-1234-aabbccdd';
const other = '1797662521-1234-aabbccee';

function inClone(body: (dir: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'work-loop-usage-'));
  try {
    execFileSync('git', ['init', '-q', dir]);
    body(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function command(dir: string, args: string[], input?: string) {
  const result = spawnSync('sh', [script, ...args], {
    cwd: dir,
    input,
    encoding: 'utf8'
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

function writeClaudeUsage(log: string) {
  writeFileSync(
    log,
    [
      { type: 'user', message: { content: `Worker run id: ${run}` } },
      {
        type: 'assistant',
        message: {
          id: 'm1',
          model: 'claude-test',
          usage: { output_tokens: 10 }
        }
      }
    ]
      .map((line) => JSON.stringify(line))
      .join('\n') + '\n'
  );
}

test('one worker start keeps the cumulative Codex counters once, even on failure', () => {
  inClone((dir) => {
    const log = join(dir, 'rollout.jsonl');
    const usage = {
      input_tokens: 100,
      cached_input_tokens: 40,
      cache_write_input_tokens: 10,
      output_tokens: 20,
      reasoning_output_tokens: 12
    };
    const snapshot = (total: object) => ({
      type: 'event_msg',
      payload: { type: 'token_count', info: { total_token_usage: total } }
    });
    const user = (text: string) => ({
      type: 'response_item',
      payload: {
        type: 'message',
        role: 'user',
        content: [{ type: 'input_text', text }]
      }
    });
    const writeLog = (file: string, lines: object[]) =>
      writeFileSync(
        file,
        lines.map((line) => JSON.stringify(line)).join('\n') + '\n'
      );
    const prompt = user(`Worker run id: ${run}`);
    command(dir, ['usage-start', run, 'implement', issue]);
    writeLog(log, [
      {
        type: 'session_meta',
        payload: { id: 'private-session-id', source: 'cli' }
      },
      user(
        '# AGENTS.md instructions for /checkout\n\n<INSTRUCTIONS>\nCheckout context\n</INSTRUCTIONS>'
      ),
      prompt,
      { type: 'turn_context', payload: { model: 'gpt-test' } },
      snapshot({ ...usage, input_tokens: 50, cached_input_tokens: 10 }),
      snapshot(usage),
      snapshot(usage)
    ]);
    writeLog(join(dir, 'approval.jsonl'), [
      { type: 'session_meta', payload: { source: { subagent: 'review' } } },
      prompt,
      snapshot({ ...usage, output_tokens: 80 })
    ]);
    writeLog(join(dir, 'unrelated.jsonl'), [
      { type: 'session_meta', payload: { source: 'cli' } },
      user('Another worker'),
      prompt,
      snapshot({ ...usage, output_tokens: 90 })
    ]);
    // Codex archives the log of a finished T3 worker. The others stay in sessions.
    const sessions = join(dir, 'codex/sessions');
    const archive = join(dir, 'codex/archived_sessions');
    for (const path of [sessions, archive])
      mkdirSync(path, { recursive: true });
    renameSync(log, join(archive, 'rollout.jsonl'));
    for (const name of ['approval.jsonl', 'unrelated.jsonl'])
      renameSync(join(dir, name), join(sessions, name));
    // Two sessions claiming the same worker are ambiguous even with equal totals.
    const copy = join(sessions, 'second.jsonl');
    copyFileSync(join(archive, 'rollout.jsonl'), copy);
    command(dir, ['usage-start', other, 'implement', issue]);
    writeFileSync(
      copy,
      readFileSync(copy, 'utf8')
        .replaceAll(run, other)
        .replace('private-session-id', 'second-session-id')
    );
    copyFileSync(copy, join(archive, 'third.jsonl'));
    command(dir, ['usage-end', other, 'complete', '-', 'codex', sessions]);
    command(dir, ['usage-end', run, 'complete', '-', 'codex', sessions]);
    const text = command(dir, ['usage-records']);
    const result = JSON.parse(text);
    const records = new Map(
      result.records.map((r: { id: string; usage: object }) => [r.id, r.usage])
    );
    assert.deepEqual([...records.keys()].length, 2);
    assert.ok(!records.get(other)?.toString());
    assert.deepEqual(records.get(run), [
      {
        model: 'gpt-test',
        uncached: 50,
        cacheRead: 40,
        cacheWrite: 10,
        output: 20
      }
    ]);
    assert.doesNotMatch(
      text,
      /private-session-id|rollout\.jsonl|reasoning_output_tokens/
    );
  });
});

test('a started worker with no bound client record stays uncovered', () => {
  inClone((dir) => {
    const log = join(dir, 'unrelated.jsonl');
    writeFileSync(
      log,
      [
        { type: 'user', message: { content: 'Another worker' } },
        { type: 'user', message: { content: `Worker run id: ${run}` } },
        {
          type: 'assistant',
          message: { id: 'm1', usage: { output_tokens: 90 } }
        }
      ]
        .map((line) => JSON.stringify(line))
        .join('\n') + '\n'
    );
    command(dir, ['usage-start', run, 'review', issue]);
    command(dir, ['usage-end', run, 'complete', 'none', 'claude', log]);
    const { records } = JSON.parse(command(dir, ['usage-records']));
    assert.equal(records.length, 1);
    assert.equal(records[0].complete, false);
    assert.deepEqual(records[0].usage, []);
  });
});

test('a directory lookup can complete a partial record from the unchanged log', () => {
  inClone((dir) => {
    command(dir, ['usage-start', run, 'review', issue]);
    writeClaudeUsage(join(dir, 'worker.jsonl'));
    command(dir, ['usage-end', run, 'partial', '-', 'claude', dir]);
    const partial = JSON.parse(command(dir, ['usage-records'])).records[0];
    assert.equal(partial.complete, false);
    assert.equal(partial.usage[0].output, 10);

    command(dir, ['usage-end', run, 'complete', 'claim', 'claude', dir]);
    const complete = JSON.parse(command(dir, ['usage-records'])).records[0];
    assert.equal(complete.complete, true);
    assert.equal(complete.event, 'claim');
    assert.deepEqual(complete.usage, partial.usage);
  });
});

test('a Claude projects directory can bind a builtin worker under subagents', () => {
  inClone((dir) => {
    const project = join(dir, 'project');
    const subagents = join(project, 'session', 'subagents');
    mkdirSync(subagents, { recursive: true });
    command(dir, ['usage-start', run, 'review', issue]);
    writeClaudeUsage(join(subagents, 'agent-worker.jsonl'));
    command(dir, ['usage-end', run, 'complete', '-', 'claude', project]);
    const record = JSON.parse(command(dir, ['usage-records'])).records[0];
    assert.equal(record.complete, true);
    assert.equal(record.usage[0].output, 10);
  });
});

test('accepted-issue medians include earlier retries and omit incomplete issues per metric', () => {
  inClone((dir) => {
    const starts = [
      [issue, 'implement', 'a', 100],
      [issue, 'review', 'b', 80],
      ['github:test/repo#2', 'implement', 'c', 50],
      ['github:test/repo#3', 'implement', 'd', 90],
      [issue, 'implement', 'retry', 40]
    ] as const;
    for (const [index, [ref, stage, event, tokens]] of starts.entries()) {
      const start = `${run.slice(0, -1)}${index}`;
      const log = join(dir, `${event}.jsonl`);
      writeFileSync(
        log,
        [
          { type: 'user', message: { content: `Worker run id: ${start}` } },
          {
            type: 'assistant',
            message: {
              id: 'm1',
              model: 'claude-test',
              usage: {
                input_tokens: tokens,
                cache_read_input_tokens: 0,
                cache_creation_input_tokens: 0,
                output_tokens: 10
              }
            }
          }
        ]
          .map((line) => JSON.stringify(line))
          .join('\n') + '\n'
      );
      command(dir, ['usage-start', start, stage, ref]);
      command(dir, ['usage-end', start, 'complete', event, 'claude', log]);
    }

    const { records } = JSON.parse(command(dir, ['usage-records']));
    const start =
      Math.max(
        ...records.map((record: { started: number }) => record.started)
      ) + 1;
    const end = start + 100;
    const acceptedAt = start + 50;
    const tracker = {
      start,
      end,
      populationComplete: true,
      issues: [
        {
          issue,
          acceptedAt,
          readyAt: acceptedAt - 80,
          returned: true,
          history: true
        },
        {
          issue: starts[2][0],
          acceptedAt,
          readyAt: null,
          returned: null,
          history: true
        },
        {
          issue: starts[3][0],
          acceptedAt: null,
          readyAt: null,
          returned: false,
          history: true
        }
      ],
      events: [
        ...starts.map(([ref, stage, id], index) => ({
          issue: ref,
          stage,
          id,
          at: records[index].started
        })),
        { issue: starts[2][0], stage: 'review', id: 'missing', at: start + 20 },
        { issue: starts[3][0], stage: 'review', id: 'open', at: start + 30 },
        { issue, stage: 'implement', id: 'later', at: acceptedAt + 1 }
      ]
    };
    const text = command(dir, ['usage-report'], JSON.stringify(tracker));
    const result = JSON.parse(text);
    assert.deepEqual(result.accepted.metrics.uncached, {
      measuredStarts: 4,
      includedIssues: 1,
      excludedIssues: 1,
      median: 220,
      distribution: [{ from: 0, to: 10000, issues: 1 }],
      partial: 50
    });
    assert.equal(result.accepted.observedStarts, 5);
    assert.deepEqual(result.accepted.attempts, {
      dispatches: 4,
      linked: 4,
      unlinkedEvents: 1,
      unfinished: 0
    });
    assert.equal(result.returned.metrics.output.median, 30);
    assert.equal(result.unknownReturnHistory, 1);
    assert.equal(result.accepted.elapsed.median, 80);
    assert.equal(result.outsideCohort.open.observedStarts, 1);
    assert.equal(result.outsideCohort.afterAcceptance.observedStarts, 1);
    assert.doesNotMatch(text, /github:test\/repo|1797662521/);
  });
});

test('a provider bucket and two overlapping starts cannot settle a missing claim link', () => {
  inClone((dir) => {
    for (const id of [run, other])
      command(dir, ['usage-start', id, 'implement', issue]);
    const { records } = JSON.parse(command(dir, ['usage-records']));
    const at =
      Math.max(...records.map((r: { started: number }) => r.started)) + 1;
    const evidence = {
      start: at - 10,
      end: at + 10,
      populationComplete: true,
      issues: [{ issue, history: true, acceptedAt: at + 1 }],
      events: [{ issue, stage: 'implement', id: 'unmatched', at }],
      providerDay: { input_tokens: 300, output_tokens: 100 }
    };
    const text = command(dir, ['usage-report'], JSON.stringify(evidence));
    const { accepted } = JSON.parse(text);
    assert.deepEqual(accepted.attempts, {
      dispatches: 2,
      linked: 0,
      unlinkedEvents: 1,
      unfinished: 2
    });
    assert.equal(accepted.populationLowerBound, true);
    assert.equal(accepted.observedStarts, 2);
    assert.equal(accepted.metrics.output.includedIssues, 0);
    assert.equal(accepted.metrics.output.partial, null);
    assert.doesNotMatch(text, /unmatched|github:test|1797662521|providerDay/);
  });
});

test('a reset loses that counter and an absent final snapshot cannot confirm earlier totals', () => {
  inClone((dir) => {
    const counts = {
      input_tokens: 40,
      cached_input_tokens: 10,
      cache_write_input_tokens: 0,
      output_tokens: 8
    };
    for (const [id, last] of [
      [run, { ...counts, output_tokens: 2 }],
      [other, null]
    ] as const) {
      command(dir, ['usage-start', id, 'implement', issue]);
      const log = join(dir, 'usage.jsonl');
      const lines = [
        {
          type: 'event_msg',
          payload: { type: 'user_message', message: `Worker run id: ${id}` }
        },
        { type: 'turn_context', payload: { model: 'test' } },
        ...[counts, last].map((total) => ({
          type: 'event_msg',
          payload: { type: 'token_count', info: { total_token_usage: total } }
        }))
      ];
      writeFileSync(log, lines.map((line) => JSON.stringify(line)).join('\n'));
      command(dir, ['usage-end', id, 'complete', 'none', 'codex', log]);
    }
    const { records } = JSON.parse(command(dir, ['usage-records']));
    for (const record of records) {
      assert.equal(record.usage[0].output, null);
      assert.equal(record.usage[0].uncached, record.id === run ? 30 : null);
      assert.equal(record.usage[0].cacheWrite, record.id === run ? 0 : null);
    }
  });
});

test('Claude cannot use an earlier snapshot after a missing final counter', () => {
  inClone((dir) => {
    const log = join(dir, 'worker.jsonl');
    writeClaudeUsage(log);
    const more = [
      { id: 'm1', model: 'claude-test' },
      { id: 'm2', model: 'claude-test', usage: { output_tokens: 0 } }
    ];
    writeFileSync(
      log,
      readFileSync(log, 'utf8') +
        more
          .map((message) => JSON.stringify({ type: 'assistant', message }))
          .join('\n')
    );
    command(dir, ['usage-start', run, 'review', issue]);
    command(dir, ['usage-end', run, 'complete', 'none', 'claude', log]);
    const { records } = JSON.parse(command(dir, ['usage-records']));
    assert.equal(records[0].usage[0].output, null);
    assert.equal(records[0].usage[0].partial.output, 0);
  });
});

test('adjacent windows assign an acceptance once and keep its earlier retry', () => {
  inClone((dir) => {
    const history = {
      populationComplete: true,
      issues: [{ issue, history: true, acceptedAt: 30, returned: true }],
      events: [
        { issue, stage: 'implement', at: 11, id: 'first' },
        { issue, stage: 'implement', at: 14, id: 'retry' },
        { issue, stage: 'review', at: 30, beforeAcceptance: true, id: 'last' }
      ]
    };
    const period = (start: number, end: number) =>
      JSON.parse(
        command(
          dir,
          ['usage-report'],
          JSON.stringify({ ...history, start, end })
        )
      );
    const before = period(10, 30);
    assert.equal(before.accepted.issues, 0);
    assert.equal(before.accepted.metrics.output.median, undefined);
    assert.equal(before.outsideCohort.open.observedStarts, 2);
    const after = period(30, 50);
    assert.equal(after.accepted.issues, 1);
    assert.equal(after.returned.observedStarts, 3);
    assert.equal(after.returned.attempts.unlinkedEvents, 3);
    assert.equal(after.accepted.metrics.output.partial, null);
  });
});
