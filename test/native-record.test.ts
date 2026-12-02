// The native record of what the client decides for the pre-approved commands.
//
// `test/allowed-tools.test.ts` holds the rules to a model of how the client matches them.
// A model can be wrong about the client, so `test/native/pre-approvals/` keeps what a real
// run decided — the client's version, the rules in force, one decision per command — and a
// script that replays it. Replaying spends tokens and is no part of the gate. What the gate
// can hold is that the record still speaks about the rules the skills grant today: a grant
// that changed leaves a record about something else.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { discoverSkills, paths } from '../scripts/gen-skills.ts';
import { ROOT } from './helpers.ts';

const DIR = join(ROOT, 'test', 'native', 'pre-approvals');
const raw = readFileSync(join(DIR, 'record.json'), 'utf8');
const record = JSON.parse(raw) as {
  client: string;
  recorded: string;
  model: string;
  settings: string;
  rules: string[];
  cases: {
    command: string;
    kind: 'read' | 'write';
    with: string;
    without: string;
  }[];
  effects: Record<string, unknown>;
};

/** Every `allowed-tools` entry any skill grants, as written. */
const granted = new Set(
  discoverSkills(paths(ROOT)).flatMap((skill) => {
    const md = readFileSync(
      join(ROOT, 'skills', skill.path, 'SKILL.md'),
      'utf8'
    );
    const front = /^---\n([\s\S]*?)\n---\n/.exec(md)?.[1] ?? '';
    const list = /^allowed-tools:\n((?: {2}- .*\n?)+)/m.exec(front)?.[1] ?? '';
    return list
      .split('\n')
      .map((line) => line.replace(/^ {2}- /, '').trim())
      .filter(Boolean);
  })
);

describe('the native record of the pre-approved commands', () => {
  test('names the client it was taken with and the settings in force', () => {
    assert.match(record.client, /^Claude Code \d+\.\d+\.\d+$/);
    assert.match(record.recorded, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(record.settings, /--setting-sources project/);
  });

  test('speaks about rules the skills grant today', () => {
    assert.ok(
      granted.size > 50,
      'the frontmatter reader found next to nothing'
    );
    for (const rule of record.rules)
      assert.ok(
        granted.has(rule),
        `no skill grants "${rule}" any more — replay the record with the rule that replaced it`
      );
  });

  test('holds an allowed read and a write that asks, and the rules are what allows the read', () => {
    const reads = record.cases.filter((c) => c.kind === 'read');
    const writes = record.cases.filter((c) => c.kind === 'write');
    assert.ok(reads.length > 0 && writes.length > 0);
    for (const c of reads) {
      assert.equal(c.with, 'allow', `${c.command} under the rules`);
      // Without this the read might run because the client lets it through anyway.
      assert.equal(c.without, 'ask', `${c.command} without the rules`);
    }
    for (const c of writes)
      assert.equal(c.with, 'ask', `${c.command} under the rules`);
  });

  test('every rule is exercised by a command it covers', () => {
    for (const rule of record.rules) {
      const inner = /^Bash\((.*)\)$/.exec(rule)?.[1] ?? '';
      const prefix = inner.endsWith(':*') ? inner.slice(0, -2) : null;
      assert.ok(
        record.cases.some((c) =>
          prefix === null
            ? c.command === inner
            : c.command.startsWith(`${prefix} `)
        ),
        `no recorded command runs under "${rule}"`
      );
    }
  });

  test('carries nothing of the machine it was taken on', () => {
    for (const secret of [
      homedir(),
      userInfo().username === 'root' ? '/root/' : userInfo().username
    ])
      assert.ok(!raw.includes(secret), `the record names ${secret}`);
    assert.doesNotMatch(raw, /\/tmp\/|\/home\/|\/Users\//);
  });

  test('the replay script parses', () => {
    const out = spawnSync('sh', ['-n', join(DIR, 'replay.sh')], {
      encoding: 'utf8'
    });
    assert.equal(out.status, 0, out.stderr);
  });
});
