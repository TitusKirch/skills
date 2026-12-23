// Who set the run up and which route a start takes.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  api,
  approval,
  authorization,
  dry,
  harness,
  parent,
  signIn
} from './fixtures/t3.ts';

describe('the operator set the run up', () => {
  it('starts without any saved trust when the operator began the top thread in the app', () => {
    for (const creationSource of ['web', 'mobile']) {
      using h = harness();
      h.t3.change('main', { creationSource });
      const w = parent(h);
      h.ok(w.dry());
    }
  });

  it('holds under any other top thread until the operator answers for this run and clone', () => {
    using h = harness();
    const setup = {
      run: authorization.run,
      clone: join(h.clone, '.git'),
      message: 'message-9'
    };
    for (const by of [
      { createdBy: 'agent', creationSource: 'mcp' },
      { createdBy: 'system', creationSource: 'server' },
      { createdBy: 'agent', creationSource: 'web' },
      { createdBy: 'user', creationSource: 'provider' }
    ]) {
      h.t3.change('main', by);
      h.held(dry(h), /Ask once/);
    }
    for (const wrong of [
      { ...setup, run: 'another' },
      { ...setup, clone: h.base },
      { ...setup, message: '' }
    ])
      h.held(dry(h, { setup: wrong }), /Ask once/);
    // The answer reaches nested starts through the accepted assignment.
    h.ok(parent(h, { setup }).dry());
  });

  it('holds the one client and permission mode that would wait for an approval nobody sees', () => {
    using h = harness();
    for (const runtimeMode of ['auto', 'auto-accept-edits', 'full-access']) {
      h.t3.change('main', { runtimeMode });
      h.ok(dry(h));
    }
    h.t3.change('main', { runtimeMode: 'approval-required' });
    h.held(dry(h), /permission mode/);
    h.ok(dry(h, h.claude));
  });

  it('covers no other clone, whether a workspace run is missing or only named', () => {
    using h = harness();
    const target = join(h.base, 'target');
    mkdirSync(target);
    h.seed(target);
    const visit = { checkout: target };
    const start = (thread: string, vars = {}) =>
      h.call(thread, ['preflight'], h.selection(visit), vars, target);
    h.held(start('main'), /Ask once/);
    const w = parent(h);
    h.held(start(w.child, w.vars), /Ask once/);
  });
});

describe('the route of a start', () => {
  it('starts on a plain subscription and says what it cannot see about paid credits', () => {
    using h = harness();
    for (const [change, client] of [
      [{}, 'ChatGPT'],
      [h.claude, 'Claude']
    ] as const) {
      const { disclose } = h.ok(dry(h, change));
      assert.ok(disclose.includes(client), disclose);
      assert.match(disclose, /cannot see/);
    }
    const local = { ...signIn, login: 'local' };
    assert.deepEqual(h.ok(dry(h, { billing: 'local', signIn: local })), {
      restricted: false
    });
  });

  it('holds a subscription another credential outranks or paid overage extends', () => {
    using h = harness();
    const claude = h.claude.signIn;
    for (const change of [
      { signIn: { ...signIn, overrides: ['CODEX_API_KEY'] } },
      { signIn: { ...signIn, overrides: ['model_provider'] } },
      { signIn: { ...signIn, login: 'api_key' } },
      { ...h.claude, signIn: { ...claude, overrides: ['apiKeyHelper'] } },
      { ...h.claude, signIn: { ...claude, login: 'oauth_token' } },
      { ...h.claude, signIn },
      { billing: 'local' },
      { signIn: { ...signIn, overage: 'on' } },
      { signIn: { ...signIn, overage: 'off' } },
      { signIn: { ...signIn, account: undefined } },
      { billing: 'unknown' },
      { billing: 'api', signIn: api }
    ])
      h.held(dry(h, change));
    const on = { ...signIn, overage: 'on' };
    h.held(dry(h, { signIn: on, paid: approval }), /can cost money/);
    const overage = { ...approval, billing: 'overage' };
    assert.deepEqual(h.ok(dry(h, { signIn: on, paid: overage })), {
      restricted: false
    });
  });
});
