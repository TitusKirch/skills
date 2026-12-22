import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdtempDisposableSync,
  readFileSync,
  realpathSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { ROOT, copyStandalone } from './helpers.ts';
import {
  worker,
  root,
  authorization,
  harness,
  codex,
  claude,
  argv,
  launch,
  pass,
  admit
} from './fixtures/herdr.ts';

describe('authorization at the Herdr launch boundary', () => {
  it('requires an operator or a fresh bound assignment before acquiring or charging', () => {
    for (const proof of [
      null,
      {},
      [root, root],
      { address: 't8' },
      { ...root, core: 'other' },
      { ...root, created_ms: 9 },
      { ...root, address: 't8' },
      { ...root, address: 't99' }
    ]) {
      using h = harness();
      const r = h.call(
        'hc_prove && touch locked || exit 1\n' + launch(),
        proof
      );
      assert.notEqual(r.status, 0, JSON.stringify(proof));
      assert.ok(!existsSync(join(h.dir, 'locked')));
      assert.equal(h.calls('run').length, 0);
    }
  });

  it('holds before claim and never falls back when a delegation precondition fails', () => {
    for (const missing of [
      'hc',
      'authorization',
      'callers',
      'refusal',
      'expired',
      'other_task',
      'wrong_use',
      'relative',
      'trust',
      'checkout',
      'capability',
      'effortSupported',
      'fresh',
      'readOnly',
      'independent',
      'billingVerified',
      'paid',
      'unknown',
      'missing_billing',
      'model',
      'disabled',
      'restriction',
      'retired_profile',
      'tampered_argv'
    ]) {
      using h = harness();
      const plan: Record<string, unknown> = {
        provider: 'codex',
        model: 'model',
        effort: 'high',
        use: 'review',
        authorization,
        callers: [join(worker, 'REFERENCE.md')],
        checkout: h.dir,
        client: join(h.dir, 'codex'),
        env: join(h.dir, 'env'),
        hc: join(h.dir, 'checked hc'),
        trust: true,
        capability: true,
        effortSupported: true,
        billing: 'subscription',
        billingVerified: true,
        independent: true,
        fresh: true,
        readOnly: true
      };
      const vars: Record<string, string> = {};
      if (missing === 'hc') vars.hc = '/absent';
      else if (missing === 'refusal')
        plan.authorization = { ...authorization, current: false };
      else if (missing === 'expired')
        plan.authorization = { ...authorization, until: 1 };
      else if (missing === 'other_task') vars.task_run = 'another';
      else if (missing === 'independent') plan.independent = false;
      else if (missing === 'wrong_use')
        plan.authorization = { ...authorization, uses: ['implement'] };
      else if (missing === 'relative') plan.checkout = vars.cwd = '.';
      else if (missing === 'missing_billing') delete plan.billing;
      else if (missing === 'paid' || missing === 'unknown')
        plan.billing = missing === 'paid' ? 'api' : 'unknown';
      else if (missing === 'disabled') vars.TITUSKIRCH_SKILLS_UNATTENDED = '0';
      else if (missing === 'retired_profile')
        vars.TITUSKIRCH_SKILLS_PROFILE = 'legacy';
      else if (missing === 'restriction')
        execFileSync(
          'python3',
          [
            '-I',
            join(ROOT, 'skills/work/implement-issue/templates/worker-guard.py'),
            'restrict',
            'codex',
            '-',
            '825',
            'drain-a',
            '-',
            '--operator'
          ],
          { cwd: h.dir }
        );
      else delete plan[missing];
      vars.selection_codex = JSON.stringify(plan);
      const args =
        missing === 'tampered_argv' ? [...codex, '--invalid'] : codex;
      const r = h.call(admit(args), root, vars);
      assert.notEqual(r.status, 0, missing);
      assert.ok(!existsSync(join(h.dir, 'claimed')), missing);
      assert.ok(!existsSync(join(h.dir, 'charged')), missing);
      assert.equal(h.calls('run').length, 0, missing);
    }
  });

  for (const layout of ['standalone', 'shared']) {
    it(`holds a legacy queue between a current supervisor and worker at admission and start (${layout})`, () => {
      using install = mkdtempDisposableSync(join(tmpdir(), 'nested launch '));
      const add = (name: string) => {
        const path = join(install.path, name);
        if (layout === 'standalone') copyStandalone('work/' + name, path);
        else cpSync(join(ROOT, 'skills/work', name), path, { recursive: true });
        return path;
      };
      if (layout === 'shared')
        cpSync(
          join(ROOT, 'cores/tituskirch-core'),
          join(install.path, 'tituskirch-core'),
          { recursive: true }
        );
      const supervisor = add('supervise-repo');
      const queue = join(add('implement-issue-queue'), 'SKILL.md');
      const provider = add('implement-issue');
      const callers = [join(supervisor, 'REFERENCE.md'), queue];
      const binding = [
        join(supervisor, 'templates/check-dependencies.sh'),
        supervisor,
        '--optional',
        'implement-issue-queue'
      ];
      const current = readFileSync(queue, 'utf8');
      const legacy = current.replace(
        /^<!-- worker-preflight: task-v2 -->\r?\n/m,
        ''
      );
      using h = harness(provider);
      const call = (script: string) =>
        h.call(script, root, { worker_use: 'implement' }, callers);
      // Binding refuses the mixed install. Check the guard independently as well.
      writeFileSync(queue, legacy);
      const refused = spawnSync('sh', binding, { encoding: 'utf8' });
      assert.equal(refused.status, 1, refused.stderr);
      assert.equal(refused.stdout, '');
      assert.match(refused.stderr, /incompatible worker guard/);
      const held = call(admit());
      assert.equal(held.status, 1, held.stderr);
      assert.match(held.stderr, /Hold:/);
      assert.ok(!existsSync(join(h.dir, 'claimed')));
      assert.ok(!existsSync(join(h.dir, 'charged')));
      assert.equal(h.calls('run').length, 0);

      writeFileSync(queue, current);
      const pinned = execFileSync('sh', binding, { encoding: 'utf8' });
      for (const path of [
        ...callers,
        join(provider, 'REFERENCE.md'),
        join(provider, 'templates/worker-guard.py')
      ])
        assert.ok(pinned.includes('\t' + realpathSync(path) + '\t'), path);
      pass(call(launch(codex, 'hc_preflight')));
      writeFileSync(queue, legacy);
      const start = call(launch());
      assert.equal(start.status, 1, start.stderr);
      assert.match(start.stderr, /Hold:/);
      assert.ok(!existsSync(join(h.dir, 'pending')));
      assert.equal(h.calls('run').length, 0);

      // Even if the marker survives a replacement, pinned checksums must still hold.
      writeFileSync(queue, current + '\nChanged.\n');
      const changed = spawnSync(
        'sh',
        [...binding, '--recheck', pinned.trimEnd()],
        { encoding: 'utf8' }
      );
      assert.equal(changed.status, 1, changed.stderr);
      assert.match(changed.stderr, /validated provider changed/);
    });
  }

  it('holds a third issue before charging and stops a revoked retry without blocking covered work', () => {
    using h = harness();
    const limited = `selection_codex=$(printf '%s' "$selection_codex" | jq '.authorization.issues=["823","824"]')\n`;
    const held = h.call(limited + admit());
    assert.notEqual(held.status, 0);
    assert.ok(!existsSync(join(h.dir, 'charged')));
    assert.ok(!existsSync(join(h.dir, 'claimed')));
    assert.equal(h.calls('run').length, 0);
    pass(h.call(limited + admit(), root, { issue: '823' }));
    const retry = h.call(
      [
        limited + launch(codex, 'hc_preflight'),
        'touch readmitted',
        `selection_codex=$(printf '%s' "$selection_codex" | jq '.authorization.current=false')`,
        launch()
      ].join('\n'),
      root,
      { issue: '823', worker_run: 'retry', name: 'retry' }
    );
    assert.notEqual(retry.status, 0);
    assert.ok(existsSync(join(h.dir, 'readmitted')));
    assert.equal(h.calls('run').length, 1);
    pass(
      h.call(limited + admit(), root, {
        issue: '824',
        worker_run: 'other',
        name: 'other'
      })
    );
    assert.equal(h.calls('run').length, 2);
  });

  it('rechecks permission and restrictions between admission and the actual start', () => {
    using h = harness();
    const r = h.call(
      [
        launch(codex, 'hc_preflight'),
        'touch claimed',
        'python3 -I "$guard" restrict codex - - - - --operator',
        launch()
      ].join('\n')
    );
    assert.notEqual(r.status, 0);
    assert.ok(existsSync(join(h.dir, 'claimed')));
    assert.equal(h.calls('run').length, 0);
    assert.ok(!existsSync(join(h.dir, 'pending')));
  });

  it('reuses one task across arrivals, nested retries, consensus and resumed reviews on either included client', () => {
    const callers: Record<string, string[]> = {
      implement: ['work/implement-issue-queue/SKILL.md'],
      review: [
        'work/review-issue-queue/SKILL.md',
        'work/review-issue/REFERENCE.md'
      ],
      refine: [
        'work/refine-issue-queue/SKILL.md',
        'work/refine-issue/REFERENCE.md'
      ],
      design: ['docs/design-brand/REFERENCE.md'],
      maintenance: ['repo/maintain-repo/REFERENCE.md']
    };
    const backlog = [
      ['implement', '823', 'implement'],
      ['implement', '824', 'implement'],
      ['refill', '825', 'implement'],
      ['retry', '825', 'implement'],
      ['review', '823', 'review'],
      ['review', '824', 'review'],
      ['review', '825', 'review'],
      ['resume', '825', 'review']
    ] as const;
    for (const [group, phases] of [
      ['backlog', backlog],
      ['review', ['review', 'review', 'escalation']],
      ['refine', ['draft', 'draft', 'cross', 'cross', 'check', 'check']],
      ['design', ['design', 'design']],
      ['maintenance', ['upkeep', 'retry']]
    ] as const) {
      using h = harness();
      const attendance = group === 'backlog' ? '0' : '1';
      const clientArgs = (args: string[]) =>
        args.with(1, 'TITUSKIRCH_SKILLS_UNATTENDED=' + attendance);
      const session = h.call(launch(clientArgs(codex)), root, {
        TITUSKIRCH_SKILLS_UNATTENDED: attendance
      });
      pass(session);
      const proof = JSON.parse(session.stdout);
      const dispatch = h.dispatch(group);
      const survivors = new Map<string, string>();
      for (const [i, step] of phases.entries()) {
        const [phase, issue, use] =
          typeof step === 'string' ? ([step, '825', group] as const) : step;
        const client = clientArgs(i % 2 === 0 ? codex : claude);
        const id = phase + '-' + i;
        // A fresh shell reconstructs the decision and rechecks the parent.
        const result = h.call(
          launch(client),
          proof,
          {
            TITUSKIRCH_SKILLS_UNATTENDED: attendance,
            issue,
            run: 'drain-' + use,
            worker_use: use,
            worker_run: id,
            name: group + '-' + issue + '-' + id,
            dispatch
          },
          (group === 'review'
            ? ['work/review-issue/REFERENCE.md']
            : callers[use]!
          ).map((path) => join(ROOT, 'skills', path))
        );
        pass(result);
        const child = JSON.parse(result.stdout);
        assert.equal(child.launcher, proof.address);
        assert.equal(child.run, id);
        assert.equal(child.issue, issue);
        assert.equal(child.name, group + '-' + issue + '-' + id);
        assert.ok(!survivors.has(child.address));
        const args = h.calls('run').at(-1)!;
        assert.ok(!args.join(' ').includes(authorization.run));
        assert.ok(!args.join(' ').includes(join(ROOT, 'skills')));
        assert.deepEqual(
          args.slice(args.indexOf('--') + 1),
          argv(h.dir, client)
        );
        for (const [address, body] of survivors)
          assert.equal(
            readFileSync(join(h.dir, 'live-' + address), 'utf8'),
            body
          );
        survivors.set(
          child.address,
          readFileSync(join(h.dir, 'live-' + child.address), 'utf8')
        );
      }
      assert.equal(h.calls('run').length, 1 + phases.length);
    }
  });
});
