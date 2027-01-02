import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'node:test';
import { runInNewContext } from 'node:vm';
import { ROOT } from './helpers.ts';

const reference = readFileSync(
  join(ROOT, 'skills/repo/pull-request/REFERENCE.md'),
  'utf8'
);
const body = '## Summary\n<!-- keep -->\nEdited by user\n\nCloses #51\n';
const draft = {
  repo: 1,
  source: 2,
  base: 'dev',
  head: 'fix/csv',
  sha: 'a'.repeat(40),
  title: 'fix: quote CSV',
  body,
  draft: true
};
const url = 'https://github.example/team/app/pull/42';
const request = { ...draft, url, owner: 7, open: true, bot: false };
type Request = typeof request;
const plan = {
  ...draft,
  actor: 7,
  tip: '',
  thread: 'origin',
  existing: null as Request | null,
  preview: false,
  native: true,
  combined: true,
  cli: true
};

function world(targetUrl = url) {
  const calls: string[] = [];
  const links = new Map<string, string>();
  const pulls: Request[] = [];
  const state = { tip: '', local: draft.sha };
  const host = {
    read: (_url?: string, _all = false) => ({ ...state, pages: [pulls] }),
    push(sha: string) {
      calls.push('push');
      state.tip = sha;
    },
    create(route: string, fields: typeof draft, stack: boolean) {
      calls.push(route);
      if (stack !== false) calls.push('stack');
      if (route === 'combined') {
        state.tip = fields.sha;
        links.set(targetUrl, 'origin');
      }
      pulls.push({ ...request, ...fields, url: targetUrl });
      return targetUrl;
    },
    edit(target: string, text: string) {
      calls.push('edit');
      pulls.find((x) => x.url === target)!.body = text;
    },
    linked: (target: string, thread: string) => links.get(target) === thread,
    link(target: string, thread: string) {
      calls.push('link');
      links.set(target, thread);
    }
  };
  const publish = (p: typeof plan & { autoLink?: boolean } = plan) => {
    const code = reference
      .split('// publish:begin')[1]
      ?.split('// publish:end')[0];
    assert.ok(code, 'missing publication recipe');
    return runInNewContext(code + '\npublish(p, host)', { p, host });
  };
  return { calls, links, pulls, state, host, publish };
}

it('publishes the reviewed draft once with automatic thread association', () => {
  const w = world();
  assert.equal(w.publish(), url);
  assert.deepEqual(w.calls, ['combined']);
  assert.deepEqual(w.pulls, [request]);
  assert.equal(w.links.get(url), 'origin');
  assert.equal(w.state.tip, draft.sha);
});

it('recovers a lost reply on a later page without repeating creation or linking', () => {
  const w = world();
  const create = w.host.create;
  w.host.create = (...args) => {
    create(...args);
    throw Error('reply lost');
  };
  w.host.read = (_, all) => ({
    ...w.state,
    pages: [
      [{ ...request, source: 3, owner: 8, url: url + '0' }],
      all ? w.pulls : []
    ]
  });
  assert.equal(w.publish(), url);
  assert.deepEqual(w.calls, ['combined']);
  assert.deepEqual(w.pulls, [request]);
  assert.equal(w.links.get(url), 'origin');
});

it('keeps the draft and stops on denial even when a separate link was planned', () => {
  for (const combined of [true, false]) {
    const w = world();
    const create = w.host.create;
    w.host.create = (...args) => {
      create(...args);
      w.links.clear();
      throw Object.assign(Error('denied'), { url, code: 'PERMISSION_DENIED' });
    };
    const partial = w.publish({ ...plan, combined });
    assert.deepEqual(w.calls, combined ? ['combined'] : ['push', 'native']);
    assert.deepEqual(w.pulls, [request]);
    assert.equal(w.links.size, 0);
    assert.equal(partial.url, url);
    assert.equal(partial.pending, 'thread link');
  }
});

it('leaves a missing implicit link pending until a newly approved reuse', () => {
  for (const lostReply of [false, true]) {
    const w = world();
    const create = w.host.create;
    w.host.create = (...args) => {
      create(...args);
      w.links.clear();
      if (lostReply) throw Error('reply lost');
      return url;
    };
    const partial = w.publish();
    assert.deepEqual(w.calls, ['combined']);
    assert.equal(partial.url, url);
    assert.equal(partial.pending, 'thread link');
    assert.equal(
      w.publish({ ...plan, existing: request, tip: draft.sha }),
      url
    );
    assert.deepEqual(w.calls, ['combined', 'link']);
    assert.deepEqual(w.pulls, [request]);
    assert.equal(w.links.get(url), 'origin');
  }
});

it('requires a new preview after concurrent edits, then preserves them on owned reuse', () => {
  const w = world();
  w.state.tip = draft.sha;
  const live = { ...request, body: 'reviewer note' };
  w.pulls.push({ ...live });
  const update = { ...plan, existing: request, tip: draft.sha };
  assert.throws(() => w.publish(update), /replan/);
  assert.deepEqual(w.calls, []);
  const revised = { ...update, existing: live, body: live.body + '\n' + body };
  assert.equal(w.publish(revised), url);
  assert.deepEqual(w.pulls, [{ ...request, body: revised.body }]);
  assert.deepEqual(w.calls, ['edit', 'link']);
  assert.equal(w.links.get(url), 'origin');
});

it('previews without effects and uses the permitted CLI once for an unsupported fork', () => {
  const w = world();
  const cli = { ...plan, native: false, combined: false };
  w.publish({ ...cli, preview: true });
  assert.deepEqual(w.calls, []);
  assert.throws(() => w.publish({ ...cli, cli: false }), /route/);
  assert.deepEqual(w.calls, []);
  assert.equal(w.publish(cli), url);
  assert.deepEqual(w.calls, ['push', 'cli', 'link']);
  assert.deepEqual(w.pulls, [request]);
  assert.equal(w.links.get(url), 'origin');
});

it('reports the verified URL and only the unresolved link after a silent failure', () => {
  const w = world();
  w.host.link = () => {
    w.calls.push('failed link');
  };
  const partial = w.publish({ ...plan, combined: false });
  assert.equal(partial.url, url);
  assert.equal(partial.pending, 'thread link');
  assert.deepEqual(w.pulls, [request]);
  assert.deepEqual(w.calls, ['push', 'native', 'failed link']);
  assert.equal(w.links.size, 0);
});

it('stops before pushing after drift, a competing owner, automation or an incomplete lookup', () => {
  for (const change of [{ owner: 8 }, { bot: true }, { sha: 'b'.repeat(40) }]) {
    const w = world();
    w.state.tip = draft.sha;
    w.pulls.push({ ...request, ...change });
    assert.throws(
      () => w.publish({ ...plan, existing: request, tip: draft.sha }),
      /replan/
    );
    assert.deepEqual(w.calls, []);
  }
  const w = world();
  w.state.local = 'f'.repeat(40);
  assert.throws(() => w.publish(), /replan/);
  w.state.local = draft.sha;
  w.host.read = () => ({ ...w.state, pages: [] });
  assert.throws(() => w.publish(), /replan/);
  assert.deepEqual(w.calls, []);
});

it('treats a raced create result as live data and never overwrites it', () => {
  for (const change of [
    {},
    { owner: 8 },
    { body: 'concurrent edit' },
    { draft: false },
    { open: false },
    { sha: 'b'.repeat(40) },
    { base: 'other' },
    { source: 3 }
  ]) {
    const w = world();
    const noImplicitLink = { ...plan, autoLink: false };
    const raced = { ...request, ...change };
    w.host.create = () => {
      w.calls.push('combined');
      w.state.tip = draft.sha;
      w.pulls.push(raced);
      return url;
    };
    if (Object.keys(change).length) {
      assert.throws(() => w.publish(noImplicitLink), /replan/);
      assert.deepEqual(w.calls, ['combined']);
    } else {
      assert.equal(w.publish(noImplicitLink), url);
      assert.deepEqual(w.calls, ['combined', 'link']);
    }
    assert.deepEqual(w.pulls, [raced]);
  }
});

it('reconciles an error by returned URL and retains the draft on a thrown link error', () => {
  const w = world();
  const create = w.host.create;
  w.host.create = (...args) => {
    create(...args);
    throw Object.assign(Error('interrupted'), { url });
  };
  w.host.read = (target, all) => {
    if (w.pulls.length) {
      assert.equal(target, url);
      assert.equal(all, false);
    }
    return { ...w.state, pages: [w.pulls] };
  };
  w.host.link = () => {
    throw Error('unavailable');
  };
  const partial = w.publish({ ...plan, combined: false });
  assert.equal(partial.url, url);
  assert.equal(partial.pending, 'thread link');
  assert.deepEqual(w.calls, ['push', 'native']);
  assert.deepEqual(w.pulls, [request]);
});

it('links each layer by URL while reserving native stack writes for the ordered stack recipe', () => {
  const lower = world();
  const upperUrl = 'https://github.example/team/app/pull/12';
  const upper = world(upperUrl);
  const first = { ...plan, source: 1, head: 'model' };
  const second = {
    ...first,
    head: 'api',
    base: 'model',
    sha: 'b'.repeat(40),
    combined: false
  };
  upper.state.local = second.sha;
  assert.equal(lower.publish(first), url);
  assert.equal(upper.publish(second), upperUrl);
  assert.deepEqual(lower.calls, ['combined']);
  assert.deepEqual(upper.calls, ['push', 'native', 'link']);
  assert.deepEqual(
    [...lower.links, ...upper.links],
    [
      [url, 'origin'],
      [upperUrl, 'origin']
    ]
  );
  assert.deepEqual(
    [...lower.pulls, ...upper.pulls].map((pr) => [pr.base, pr.head, pr.draft]),
    [
      ['dev', 'model', true],
      ['model', 'api', true]
    ]
  );
});

it('holds after a lost reply when a closed match makes recovery ambiguous', () => {
  const w = world();
  const create = w.host.create;
  w.host.create = (...args) => {
    create(...args);
    throw Error('reply lost');
  };
  w.host.read = (_, all) => ({
    ...w.state,
    pages: all
      ? [[{ ...request, open: false, url: url + '0' }], w.pulls]
      : [w.pulls]
  });
  assert.throws(() => w.publish(), /replan/);
  assert.deepEqual(w.calls, ['combined']);
  assert.deepEqual(w.pulls, [request]);
});
