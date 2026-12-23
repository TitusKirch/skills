// What the migration tool reads besides the config: local issue files and the trackers that apply.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { suite, test } from 'node:test';
import { world } from './fixtures/migration.ts';
import { ROOT } from './helpers.ts';

const templates = join(ROOT, 'skills/meta/update-tituskirch-skills/templates');

suite('config readers', { concurrency: 4 }, () => {
  test('a local issue is read by its own readers, and what they refuse counts as a claim', async (t) => {
    // The refusal names the file.
    const box = world(t);
    const local = { issue: { tracker: 'local' } };
    const migrate = async (state: string) => {
      const issue = join(box.repo, '.agents/issues/0001-example.md');
      mkdirSync(dirname(issue), { recursive: true });
      writeFileSync(issue, `---\nnumber: 1\ntitle: 'A'\n${state}---\n`);
      box.git('add', '-A');
      box.git('commit', '-qm', 'state');
      await box.show({ ...local, work: { parallel: true } });
      return box.accepts(local, {}, '--claims', '0');
    };
    assert.match(
      (await migrate('"state": "implementing"\nassignee: \'a\'\n')).stderr,
      /active claims .*0001-example\.md/
    );
    assert.equal((await migrate('')).ok, true);

    // Then every spelling one by one.
    const active = [
      'state: implementing',
      '"state": "implementing"',
      "'state' : 'reviewing'",
      'state: "\\u0069mplementing"',
      'state: refining # until noon',
      'extra: 1\nstate: implementing'
    ];
    const unreadable = [
      'state:\n  implementing',
      'state: &a implementing',
      'state: !!str implementing',
      '? state\n: implementing',
      '<<: {state: implementing}',
      '{state: implementing}',
      'state: approved\n"state": implementing',
      'state: approved\nstate: approved',
      'state: [implementing]',
      'state: false',
      'state: hold'
    ];
    const resting = [
      '',
      'state:',
      'state: null',
      "state: ''",
      "state: 'approved'",
      '"state": "accepted"',
      'extra: 1',
      // Only the top level of the opening metadata counts.
      'extra:\n  state: implementing'
    ];
    const files = [...active, ...unreadable, ...resting].map(
      (line) =>
        `---\nnumber: 1\ntitle: 'A'\n${line ? line + '\n' : ''}---\n\nstate: implementing\n`
    );
    files.push('no metadata', '---\nstate: approved\n');
    const code = `import json, sys, runpy
sys.dont_write_bytecode = True
sys.path.insert(0, sys.argv[1])
import migrate
issue = runpy.run_path(sys.argv[1] + "/project-store.py")["issue"]
print(json.dumps([migrate.state(issue, "0001-a.md", text.encode()) in migrate.RESTING for text in json.load(sys.stdin)]))`;
    const run = spawnSync('python3', ['-c', code, templates], {
      input: JSON.stringify(files),
      encoding: 'utf8'
    });
    assert.equal(run.status, 0, run.stderr);
    const rest = JSON.parse(run.stdout) as boolean[];
    for (const [index, file] of files.entries())
      assert.equal(
        rest[index],
        index >= active.length + unreadable.length && index < files.length - 2,
        file
      );
  });

  test('a setting is judged by every tracker that can apply, the root and each profile', async (t) => {
    const box = world(t);
    const idle = async (doc: object) =>
      [...(await box.show(doc)).stdout.matchAll(/^No effect: (.+)$/gm)].map(
        ([, line]) => [
          line!.split(' ')[0],
          /(\w+) has no append/.exec(line!)?.[1],
          / in profile(\[.*\])$/.exec(line!)?.[1]
        ]
      );
    const name = 'work.refine.append';
    const append = { refine: { append: true } };
    const root = (tracker?: string) => ({
      ...(tracker ? { issue: { tracker, linear: { team: 'ENG' } } } : {}),
      work: append
    });
    const on = (...trackers: string[]) => ({
      profiles: Object.fromEntries(
        trackers.map((tracker, at) => [`p${at}`, { work: { tracker } }])
      )
    });
    for (const [doc, found] of [
      // Neither tracker of the finding can append.
      [
        { ...root('github'), ...on('gitlab') },
        [[name, 'github', undefined], [name, 'gitlab', '[1]']] // prettier-ignore
      ],
      [{ ...root('linear'), ...on('local') }, []],
      [
        { ...root('linear'), ...on('local', 'github', 'github') },
        [[name, 'github', '[2, 3]']]
      ],
      [{ ...root('gitlab'), ...on('linear') }, [[name, 'gitlab', undefined]]],
      // Without a tracker only the forge is left, and no forge has an append.
      [root(), [[name, 'tracker', undefined]]],
      // The setting can also stand in the profile alone.
      [
        { issue: { tracker: 'github' }, profiles: { ci: { work: append } } },
        [[name, 'github', '[1]']]
      ],
      [
        {
          issue: { tracker: 'local' },
          superviseRepo: { closeAccepted: true },
          ...on('github')
        },
        [['superviseRepo.closeAccepted', undefined, undefined]]
      ]
    ] as const)
      assert.deepEqual(await idle(doc), found, JSON.stringify(doc));
  });
});
