import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { approval, server, signIn, worker } from './fixtures/t3.ts';
import { world } from './fixtures/workspace.ts';
import { parallel } from './fixtures/workspace-overlap.ts';
import { ROOT, copyStandalone } from './helpers.ts';

const source = join(worker, 'templates/worker-guard.py');

test('workspace preview can inspect active guard coverage without even initializing a directory', () => {
  using w = world();
  const cwd = w.rows[0]!.localPath;
  const status = (...args: string[]) =>
    spawnSync('python3', ['-I', source, ...args], {
      cwd,
      env: w.env,
      encoding: 'utf8'
    });
  const r = status('status');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).rules, []);
  assert.equal(existsSync(join(cwd, '.git/tituskirch-worker-guard')), false);
  const a = status(
    'restrict',
    'codex',
    '-',
    '-',
    'workspace',
    '-',
    '--operator'
  );
  assert.equal(a.status, 0, a.stderr);
  assert.equal(JSON.parse(status('status').stdout).rules[0].run, 'workspace');
});

for (const variant of ['visit', 'paid', 'rehearsal'])
  test(
    {
      visit:
        'a visit starts one supervisor in the target clone under the original grant and restrictions',
      paid: 'an approved paid route reaches the guard exactly as the operator confirmed it',
      rehearsal:
        'a rehearsal gets one read-only start in the coordinator and may start no workers'
    }[variant]!,
    () => {
      const describe = variant === 'rehearsal';
      const paid =
        variant === 'paid'
          ? { ...approval, uses: ['supervisor', 'implement'] }
          : null;
      using w = parallel(['work']);
      const overlap = variant === 'visit';
      if (paid) {
        Object.assign(w.preview, { until: null });
        Object.assign(w.pre[0]!, {
          limits: { starts: null, seconds: null },
          deadline: null
        });
        const bill = (change: object) =>
          Object.assign(w.client, { billing: 'api' }, change);
        for (const wrong of [
          true,
          { ...paid, provider: 'claude' },
          { ...paid, billing: 'overage' }
        ]) {
          bill({ paid: wrong });
          w.call('preview', w.preview, false);
        }
        bill({ paid });
      }
      Object.assign(w.choices[0]!, { constraints: ['sensitive-private-note'] });
      if (describe)
        Object.assign(w.pre[0]!, {
          outcome: 'blocked',
          next: null,
          reason: 'verify client'
        });
      const auth = w.confirm(
        describe
          ? { ...w.preview, rehearsal: w.rehearsal() }
          : overlap
            ? w.plan
            : w.preview
      );
      const first = w.call(
        'begin',
        overlap ? w.dispatch(auth, 0) : w.sequential(auth)
      );
      const e = describe
        ? w.call('rehearse', {
            ...auth,
            launcher: 'main',
            reconciled: true,
            workers: [],
            locks: [],
            charges: []
          })
        : first;
      // Looks like the listed clone. The operator confirmed no visit there.
      const other = join(w.home, 'other');
      for (const cwd of [e.path, other])
        for (const args of [
          ['init', '-q', cwd],
          ['-C', cwd, 'commit', '-q', '--allow-empty', '-m', 'seed']
        ])
          spawnSync(
            'git',
            ['-c', 'user.name=t', '-c', 'user.email=t@example.org', ...args],
            { env: w.env }
          );
      const t3 = server(w.bin, w.home);
      const worktreePath =
        variant === 'visit' ? join(w.home, 'linked') : e.path;
      if (variant === 'visit')
        execFileSync(
          'git',
          ['worktree', 'add', '-q', '--detach', worktreePath],
          { cwd: e.path, env: w.env }
        );
      const base = execFileSync('git', ['rev-parse', 'HEAD'], {
        cwd: e.path,
        env: w.env,
        encoding: 'utf8'
      }).trim();
      const block = readFileSync(
        join(ROOT, 'skills/work/supervise-workspace/REFERENCE.md'),
        'utf8'
      ).match(
        /^# workspace-launch:begin\n([\s\S]*?)^# workspace-launch:end$/m
      )?.[1];
      assert.ok(block);
      const script = join(w.home, 'launch.sh');
      writeFileSync(script, block);
      const provider = join(w.home, 'implement-issue');
      copyStandalone('work/implement-issue', provider);
      const guard = join(provider, 'templates/worker-guard.py');
      const callers = [
        join(ROOT, 'skills/work/supervise-workspace/REFERENCE.md'),
        join(ROOT, 'skills/work/supervise-repo/REFERENCE.md'),
        join(provider, 'COORDINATION.md')
      ];
      const selection = {
        driver: 'codex',
        instance: 'codex',
        model: w.client.model,
        effort: w.client.effort,
        billing: w.client.billing,
        catalog: [w.client.model],
        signIn: paid ? { ...signIn, login: 'api_key' } : signIn,
        paid,
        capability: true,
        effortSupported: true,
        task: auth.run,
        issue: e.task,
        run: e.task,
        attempt: e.supervisor,
        use: e.kind,
        nested: !describe,
        readOnly: describe,
        callers,
        checkout: e.path,
        launch: w.home,
        ...(overlap && {
          worktree: { supported: true, projectId: w.preview.t3.project, base }
        }),
        skill: 'supervise-repo',
        prompt: 'Read the target instructions first. Then follow the entry.',
        authorization: {
          run: auth.run,
          current: true,
          issues: [e.task],
          uses: [e.kind],
          until: e.deadline
        }
      };
      const launch = (
        update: object = {},
        change: object = {},
        args: string[] = []
      ) =>
        spawnSync('sh', ['-e', '--', script, ...args], {
          cwd: w.home,
          env: {
            ...w.env,
            T3CODE_THREAD_ID: 'main',
            TITUSKIRCH_SKILLS_UNATTENDED: '1',
            guard,
            workspace_ref: callers[0]!,
            supervisor_ref: callers[1]!,
            worker_ref: callers[2]!,
            ticket: JSON.stringify({ ...e, ...change }),
            selection: JSON.stringify({ ...selection, ...update })
          },
          encoding: 'utf8'
        });
      const refused = (update: object = {}, change: object = {}) => {
        const r = launch(update, change);
        assert.notEqual(r.status, 0, JSON.stringify({ update, change }));
        assert.equal(r.stdout, '');
        return r.stderr;
      };
      // The operator confirmed the list, whoever opened the coordinating thread.
      for (const [createdBy, creationSource] of [
        ['user', 'web'],
        ['agent', 'mcp'],
        ['system', 'server']
      ]) {
        t3.root('main', { createdBy, creationSource, worktreePath });
        const r = launch({}, {}, ['--dry-run']);
        assert.equal(r.status, 0, `${createdBy}: ${r.stderr}`);
      }
      let transfer: (() => { state: string }) | undefined;
      if (!paid && !describe) {
        // It answers for this clone and this visit only.
        assert.match(refused({ checkout: other }, { path: other }), /Ask once/);
        const attempt = 'f'.repeat(24);
        assert.match(refused({ attempt }, { supervisor: attempt }), /Ask once/);
        const run = join(
          w.env.XDG_STATE_HOME,
          'tituskirch-skills/workspaces',
          auth.run + '.json'
        );
        const saved = readFileSync(run, 'utf8');
        const { visits, ...rest } = JSON.parse(saved);
        const v = visits[e.supervisor];
        const task = 'e'.repeat(24);
        assert.match(
          refused(
            {
              issue: task,
              run: task,
              authorization: { ...selection.authorization, issues: [task] }
            },
            { task }
          ),
          /Ask once/
        );
        assert.match(refused(), /Ask once/);
        for (const over of [
          { ...rest, visits, until: 1 },
          {
            ...rest,
            visits: {
              [e.supervisor]: { ...v, entry: { ...v.entry, deadline: 1 } }
            }
          }
        ]) {
          writeFileSync(run, JSON.stringify(over));
          assert.match(refused(), /Ask once/);
        }
        writeFileSync(run, saved);
        const reserved = w.reserve(e);
        transfer = reserved.launch;
        assert.equal(reserved.hold.state, 'reserved');
        w.call('entry', {
          ...auth,
          supervisor: e.supervisor,
          ledger: w.task(e, 'continue')
        });
        // A caller can present a different, internally consistent ticket.
        const switched = { ...w.client, model: 'other' };
        assert.match(
          refused(
            { model: 'other', catalog: ['other'] },
            { client: switched, clients: [switched] }
          ),
          /Ask once/
        );
      }
      if (paid) {
        refused({ paid: null });
        refused({ paid: { ...paid, limit: { starts: 99 } } });
      } else {
        refused({ signIn: { ...signIn, overrides: ['OPENAI_API_KEY'] } });
        refused({ paid: approval });
        refused({ callers: callers.slice(1) });
        refused({ nested: describe });
        refused({ checkout: w.home });
        refused({
          authorization: { ...selection.authorization, until: null }
        });
        refused({}, { launcher: 'other' });
        refused({}, { actions: ['review'] });
        if (describe) refused({ readOnly: false });
        else refused({}, { constraints: ['describe-only'] });
        refused({}, { limits: { ...e.limits, starts: e.used.starts } });
      }
      const operator = (...args: string[]) =>
        spawnSync('python3', ['-I', guard, ...args], {
          cwd: e.path,
          env: w.env,
          encoding: 'utf8'
        });
      const id = JSON.parse(
        operator('restrict', 'codex', '-', '-', auth.run, '-', '--operator')
          .stdout
      ).id;
      refused();
      assert.equal(operator('revoke', id, '--operator').status, 0);

      const r = launch();
      assert.equal(r.status, 0, r.stderr);
      assert.ok(!r.stdout.includes('sensitive-private-note'));
      const plan = JSON.parse(r.stdout);
      const reply = t3.start(plan, 'main');
      const as = (thread: string, args: string[], input = '') =>
        spawnSync('python3', ['-I', guard, ...args], {
          cwd: t3.get(thread).worktreePath,
          env: { ...w.env, T3CODE_THREAD_ID: thread },
          input,
          encoding: 'utf8'
        });
      const bound = as(
        'main',
        ['receipt', plan.assignment],
        JSON.stringify(reply)
      );
      assert.equal(bound.status, 0, bound.stderr);
      const accepted = as(reply.childThreadId, ['accept', plan.assignment]);
      assert.equal(accepted.status, 0, accepted.stderr);
      assert.equal(JSON.parse(accepted.stdout).cwd, e.path);
      const receipt = {
        assignment: plan.assignment,
        task: reply.taskId,
        run: reply.childRunId,
        thread: reply.childThreadId
      };
      assert.deepEqual(
        w.call('receipt', {
          ...auth,
          supervisor: e.supervisor,
          receipt,
          thread: t3.get(reply.childThreadId)
        }),
        receipt
      );
      if (!describe) {
        // Its workers inherit the confirmed clone and nothing beside it.
        const nested = (cwd: string, change: object = {}, dry = true) =>
          spawnSync(
            'python3',
            ['-I', guard, 'preflight', ...(dry ? ['--dry-run'] : [])],
            {
              cwd,
              env: {
                ...w.env,
                T3CODE_THREAD_ID: reply.childThreadId,
                TITUSKIRCH_ASSIGNMENT: plan.assignment,
                TITUSKIRCH_SKILLS_UNATTENDED: '1'
              },
              input: JSON.stringify({
                ...selection,
                ...(overlap && { task: e.task, run: e.supervisor }),
                skill: 'implement-issue',
                issue: 'github:team/work#1',
                attempt: e.first?.[0] ?? 'worker-1',
                use: 'implement',
                worktree: {
                  supported: true,
                  projectId: t3.get(reply.childThreadId).projectId,
                  base: execFileSync('git', ['rev-parse', 'HEAD'], {
                    cwd,
                    env: w.env,
                    encoding: 'utf8'
                  }).trim()
                },
                nested: false,
                checkout: cwd,
                authorization: {
                  ...selection.authorization,
                  run: overlap ? e.task : auth.run,
                  issues: 'backlog',
                  uses: ['implement']
                },
                ...change
              }),
              encoding: 'utf8'
            }
          );
        assert.equal(t3.get(reply.childThreadId).worktreePath, worktreePath);
        assert.match(
          nested(e.path, { worktree: { supported: false } }).stderr,
          /worktree support and project/
        );
        const inside = nested(e.path);
        assert.equal(inside.status, 0, inside.stderr);
        assert.match(nested(other).stderr, /Ask once/);
        if (overlap) {
          const rule = JSON.parse(
            operator('restrict', 'codex', '-', '-', auth.run, '-', '--operator')
              .stdout
          ).id;
          assert.match(nested(e.path).stderr, /operator restriction/);
          assert.equal(operator('revoke', rule, '--operator').status, 0);
          for (const change of [
            { run: 'other-supervisor' },
            {
              authorization: {
                ...selection.authorization,
                run: e.task,
                issues: 'backlog',
                uses: ['implement'],
                until: null
              }
            },
            { attempt: 'different' },
            { issue: 'github:team/work#2' },
            { effort: 'low' }
          ])
            assert.notEqual(nested(e.path, change).status, 0);
          assert.notEqual(nested(e.path, {}, false).status, 0);
          assert.equal(transfer!().state, 'admitted');
          w.call('entry', {
            ...auth,
            supervisor: e.supervisor,
            ledger: w.task(e, 'continue')
          });
          const authorized = nested(e.path, {}, false);
          assert.equal(authorized.status, 0, authorized.stderr);
          const writer = JSON.parse(authorized.stdout);
          assert.equal(writer.arguments.isolation, 'worktree');
          const start = t3.start(writer, reply.childThreadId);
          const received = as(
            reply.childThreadId,
            ['receipt', writer.assignment],
            JSON.stringify(start)
          );
          assert.equal(received.status, 0, received.stderr);
          const entered = as(start.childThreadId, [
            'accept',
            writer.assignment
          ]);
          assert.equal(entered.status, 0, entered.stderr);
          const target = JSON.parse(entered.stdout).cwd;
          assert.notEqual(target, worktreePath);
          assert.equal(target, t3.get(start.childThreadId).worktreePath);
          assert.equal(
            execFileSync(
              'git',
              ['rev-parse', '--path-format=absolute', '--git-common-dir'],
              { cwd: target, env: w.env, encoding: 'utf8' }
            ).trim(),
            join(e.path, '.git')
          );
          w.call('narrow', {
            ...auth,
            operator: true,
            repo: e.repo,
            actions: []
          });
          assert.notEqual(nested(e.path).status, 0);
        }
      }
      w.call('cancel', { ...auth, reason: 'revoked' });
      const late = launch();
      assert.match(late.stderr, /Ask once/);
      assert.equal(late.stdout, '');
    }
  );

test('a run begun with the previous version is refused with its remedy and left alone', () => {
  using w = world();
  const auth = w.confirm();
  // Rewrite the stored run the way the previous version saved it.
  const rewrite = `
import hashlib, json, sys
path = sys.argv[1]
data = json.load(open(path))
data.pop("checksum")
data.update(v=3)
text = json.dumps(data, sort_keys=True, separators=(",", ":"))
data["checksum"] = hashlib.sha256(text.encode()).hexdigest()
open(path, "w").write(json.dumps(data, sort_keys=True, separators=(",", ":")))
`;
  const path = join(
    w.env.XDG_STATE_HOME,
    'tituskirch-skills/workspaces',
    auth.run + '.json'
  );
  assert.equal(spawnSync('python3', ['-c', rewrite, path]).status, 0);
  const before = readFileSync(path, 'utf8');
  for (const command of ['status', 'cancel', 'finish'])
    assert.match(
      w.call(command, { ...auth, reason: 'cancelled' }, false),
      /previous skill set/
    );
  const { token } = w.call('preview', w.preview);
  assert.match(
    w.call(
      'confirm',
      { ...w.preview, token, operator: true, authority: 'again' },
      false
    ),
    /previous skill set/
  );
  assert.equal(readFileSync(path, 'utf8'), before);
});
