// Which results a coordinator accepts once the right message is found.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { harness, issue } from './fixtures/t3.ts';

import {
  ago,
  block,
  hash,
  review,
  script,
  started,
  verdict
} from './fixtures/worker-result.ts';

describe('what a result must contain', () => {
  const refined = {
    ...verdict,
    station: 'refine',
    outcome: 'awaitingWrite',
    branch: null,
    pr: null,
    head: null,
    round: null
  };
  const implemented = {
    ...verdict,
    station: 'implement',
    outcome: 'awaitingReview'
  };
  const decision = {
    version: 1,
    id: 'format',
    question: 'Which format?',
    options: [{ id: 'json', text: 'Use JSON.' }],
    recommended: 'json',
    dependsOn: [],
    status: 'answerable',
    target: { type: 'issue', ref: issue, revision: '2026-12-01T12:00:00Z' },
    answer: null
  };
  const asked = {
    ...refined,
    outcome: 'awaitingAnswers',
    recorded: 'awaitingApproval',
    questions: [decision]
  };
  const pendingWrite = { path: '/tmp/proposal', hash };

  for (const [use, good, bad] of [
    [
      'refine',
      [
        { ...asked, added: true },
        {
          ...asked,
          recorded: null,
          pendingWrite,
          questions: [
            { ...decision, target: { ...decision.target, proposal: hash } }
          ]
        },
        refined,
        { ...refined, pendingWrite: null },
        { ...refined, pendingWrite },
        { ...refined, outcome: 'error', pendingWrite }
      ],
      [
        { ...asked, round: 1 },
        { ...asked, questions: [{ ...decision, answer: undefined }] },
        { ...asked, questions: [decision, decision] },
        { ...asked, usageEvent: '701' },
        { ...asked, outcome: 'accepted' },
        { ...asked, questions: [{ ...decision, recommended: 'csv' }] },
        { ...asked, questions: [{ ...decision, answer: { option: 'json' } }] },
        { ...refined, pendingWrite: false },
        { ...refined, pendingWrite: { path: '/tmp/proposal' } },
        {
          ...refined,
          pendingWrite: { ...pendingWrite, path: 'relative/path' }
        },
        { ...refined, pendingWrite: { ...pendingWrite, hash: 'no-hash' } },
        { ...refined, outcome: 'preview', pendingWrite }
      ]
    ],
    [
      'implement',
      [implemented, { ...implemented, pendingWrite: null }],
      [
        { ...implemented, pendingWrite },
        { ...implemented, outcome: 'approved' },
        { ...implemented, recorded: undefined }
      ]
    ],
    [
      'review',
      [{ ...verdict, pendingWrite: null }],
      [
        { ...verdict, pendingWrite },
        { ...verdict, head: null },
        { ...verdict, outcome: 'awaitingReview' }
      ]
    ]
  ] as const)
    it(`checks ${use} outcomes, decision records and pending writes`, () => {
      using s = started(
        use === 'review' ? review : { use, skill: use + '-issue' }
      );
      for (const [values, state] of [
        [good, 'result'],
        [bad, 'indeterminate']
      ] as const)
        for (const [i, value] of values.entries()) {
          const run = `run:${state}:ordinal:${i}`;
          s.say(value, run);
          const seen = s.read({ latestTerminalRunId: run });
          assert.equal(seen.state, state, JSON.stringify(value));
          if (state === 'result')
            assert.deepEqual(seen.result, { assignment: s.w.id, ...value });
          else assert.equal(seen.reason, 'malformed-result');
        }
    });

  it('leaves the shape of a phase result to its caller', () => {
    using s = started({ use: 'refine', phase: 'cross-check' });
    s.say({ findings: [] });
    assert.deepEqual(s.read().result, { assignment: s.w.id, findings: [] });
  });

  it('takes a private result from the owner-only record, never from the message', () => {
    using h = harness();
    const state = join(h.base, 'private-state');
    mkdirSync(state, { mode: 0o700 });
    chmodSync(state, 0o700);
    mkdirSync(join(h.base, 'templates'), { mode: 0o700 });
    const tool = join(h.base, 'templates/project-store.py');
    const binding = 'ab'.repeat(16);
    const answer = { mode: 'external', state, id: binding };
    writeFileSync(tool, `print('${JSON.stringify(answer)}')\n`, {
      mode: 0o600
    });
    const resolved = JSON.stringify(answer);
    const w = h.begin(
      {
        issue: 'local:7',
        private: true,
        storedOutput: true,
        prompt: undefined,
        project: { state, binding, tool },
        input: { brief: 'secret'.repeat(40_000) },
        phase: 'inspect'
      },
      'main',
      { resolved }
    );
    h.ok(h.call(w.child, ['accept', w.id, '0'], undefined, { resolved }));
    h.t3.say(w.child, block({ assignment: w.id }));
    h.t3.change(w.child, { activeRunId: null });
    // The arguments of every program the helper starts are visible to other users.
    const seen = join(h.base, 'arguments');
    const jq = execFileSync('sh', ['-c', 'command -v jq'], {
      encoding: 'utf8'
    }).trim();
    writeFileSync(
      join(h.base, 'bin/jq'),
      `#!/bin/sh\nprintf '%s\\n' "$@" >>'${seen}'\nexec '${jq}' "$@"\n`,
      { mode: 0o700 }
    );
    const read = () =>
      h.ok(
        spawnSync('sh', [script, 'worker-result', w.id], {
          cwd: h.clone,
          encoding: 'utf8',
          env: h.env,
          input: JSON.stringify({
            task: {
              taskId: w.reply.taskId,
              childThreadId: w.child,
              status: 'completed',
              workState: 'result_available',
              hasPendingChildRuns: false,
              latestTerminalRunId: w.reply.childRunId,
              latestTerminalStatus: 'completed',
              hasPendingQuestion: false,
              pendingApproval: null
            },
            rows: [
              {
                threadId: w.child,
                parentThreadId: 'main',
                status: 'completed',
                waitingForInput: false,
                latestRunId: w.reply.childRunId,
                updatedAt: ago(0),
                pendingBackgroundTasks: []
              }
            ]
          })
        })
      );
    assert.equal(read().reason, 'missing-result');
    h.t3.change(w.child, { activeRunId: w.reply.childRunId });
    h.ok(h.call(w.child, ['result', w.id], { found: 'secret' }));
    h.t3.change(w.child, { activeRunId: null });
    assert.deepEqual(read().result, { found: 'secret' });
    const shown = readFileSync(seen, 'utf8');
    for (const value of ['secret', binding, state, h.clone])
      assert.ok(!shown.includes(value));
  });
});
