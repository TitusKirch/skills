import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  readdirSync,
  statSync,
  writeFileSync,
  mkdirSync,
  renameSync
} from 'node:fs';
import { join } from 'node:path';
import { readWithMode } from './helpers.ts';
import { world } from './fixtures/workspace.ts';

test('confirmation binds a complete ordered snapshot, delivery and billing without granting approval', () => {
  using w = world(['first', 'second']);
  const { choices, preview, call } = w,
    first = choices[0]!,
    second = choices[1]!;
  const pair = (extra: object) => ({
    ...preview,
    choices: [{ ...first, ...extra }, second]
  });
  const { token, changes } = call('preview', preview);
  assert.equal(changes.new.length, 2);
  for (const choices of [[first], [second, first], [first, first, second]]) {
    call(
      'confirm',
      {
        ...preview,
        choices,
        token,
        operator: true,
        authority: 'approved scope'
      },
      false
    );
  }
  for (const actions of [
    ['release'],
    ['approve'],
    ['merge-dev'],
    ['merge-main'],
    []
  ]) {
    call('preview', pair({ actions }), false);
  }
  const merges = ['1', '3'];
  const delivery = {
    provider: 'github',
    target: 'github.com/team/first',
    branch: 'dev',
    default: 'main',
    destination: w.pre[0]!.destination
  };
  const scope = { actions: ['implement', 'merge-dev'], merges, delivery };
  for (const deliveryChange of [
    { ...delivery, default: 'dev' },
    { ...delivery, branch: 'main' },
    { ...delivery, destination: 'other' },
    { ...delivery, provider: 'gitlab' }
  ]) {
    call('preview', pair({ ...scope, delivery: deliveryChange }), false);
  }
  call('preview', pair({ ...scope, merges: ['1', '1'] }), false);
  const plan = call('preview', pair(scope));
  assert.deepEqual(plan.choices[0].merges, ['1', '3']);
  call(
    'confirm',
    {
      ...pair({ ...scope, merges: ['3', '1'] }),
      token: plan.token,
      operator: true,
      authority: 'ok'
    },
    false
  );
  const auth = w.confirm();
  const dispatch = w.dispatch(auth);
  for (const override of [
    { t3: { environment: 'env-a', project: 'other' } },
    { authority: 'replacement' },
    { reconciled: false },
    { client: { ...w.client, billing: 'api' } },
    { repo: 'github:team/second' }
  ]) {
    call('begin', { ...dispatch, ...override }, false);
  }
  assert.equal(call('status', auth).intent, null);
});

test('one user lock protects overlapping workspace folders and unreadable private state holds', () => {
  using w = world();
  const auth = w.confirm();
  const state = join(w.home, 'state/tituskirch-skills/workspaces');
  const lock = join(state, 'active.json');
  assert.equal(statSync(state).mode & 0o777, 0o700);
  const initial = readWithMode(lock);
  assert.equal(initial.mode, 0o600);
  const other = w.call('preview', w.preview, true, w.home);
  const hold = w.call(
    'confirm',
    { ...w.preview, token: other.token, operator: true, authority: 'other' },
    false,
    w.home
  );
  assert.match(hold, /owner.*age.*unlock/);
  assert.deepEqual(readWithMode(lock), initial);
  const run = join(state, auth.run + '.json');
  chmodSync(run, 0o644);
  w.call('status', auth, false);
  chmodSync(run, 0o600);
  writeFileSync(run, '{');
  w.call('status', auth, false);
  w.call('begin', w.dispatch(auth), false);
  assert.deepEqual(readWithMode(lock), initial);
});

test('the operator chooses one of two main clones and remembered choices expose moves', () => {
  using w = world();
  const other = join(w.cwd, 'other');
  mkdirSync(other);
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: other, env: w.env });
  git('init', '-qb', 'dev');
  git('remote', 'add', 'origin', 'https://github.com/team/work.git');
  const source = {
    ...w.source,
    listing: {
      ...w.list(),
      rows: [...w.rows, { ...w.rows[0], localPath: other }]
    },
    tags: {
      ...w.source.tags,
      [other]: { status: 0, path: other, frozen: false }
    }
  };
  const duplicate = { ...w.choices[0], path: other };
  const both = { ...w.preview, source, choices: [...w.choices, duplicate] };
  w.call('preview', both, false);
  const alias = {
    ...both,
    source: {
      ...source,
      hosts: { ...source.hosts, gh: ['github.com'] },
      listing: {
        ...source.listing,
        rows: [...w.rows, { ...w.rows[0], localPath: other, forge: 'gh' }]
      }
    },
    choices: [
      ...w.choices,
      { ...duplicate, pre: { ...w.pre[0], repo: 'gh:team/work' } }
    ]
  };
  w.call('preview', alias, false);
  const options = {
    ...both,
    choices: [...w.choices, { ...duplicate, selection: 'decline' }]
  };
  const { token } = w.call('preview', options);
  w.call('confirm', { ...options, token, operator: true, authority: 'ok' });
  const original = w.rows[0]!.localPath;
  renameSync(original, original + '.moved');
  w.rows[0]!.localPath = original + '.moved';
  const moved = {
    ...source,
    listing: w.list(),
    tags: {
      [original + '.moved']: {
        status: 0,
        path: original + '.moved',
        frozen: false
      }
    }
  };
  const read = w.call('preview', {
    ...w.preview,
    source: moved,
    choices: [{ ...w.choices[0], path: original + '.moved' }]
  });
  assert.equal(read.changes.moved.length, 1);
  assert.ok(
    read.changes.missing.some(
      (c: { selection: string }) => c.selection === 'decline'
    )
  );
  const state = join(w.home, 'state/tituskirch-skills/workspaces');
  const remembered = readdirSync(state).find((s) => s.startsWith('choices-'))!;
  writeFileSync(join(state, remembered), 'not JSON');
  w.call('preview', options, false);
});
