// `skills:link` installs into every user-scope skills directory the clients this repo
// publishes for actually read — ~/.claude/skills for Claude Code, ~/.agents/skills for
// Codex, Cursor, OpenCode and Gemini CLI (ADR-0016). Both, always, so that
// `skills:unlink` can clear both without remembering how the link run was invoked.
//
// The symmetry is the whole design, and it is the thing that breaks quietly: a check
// left guarding one destination, an exclusion applied once instead of per destination,
// an unlink that clears the path it was written for. These tests run the real scripts
// against a throwaway HOME and assert the pair stays symmetric.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, test } from './farm.ts';
import { ROOT, bindRuntime, copyStandalone } from './helpers.ts';
import { discoverSkills, paths } from '../scripts/gen-skills.ts';

const LIB = join(ROOT, 'scripts', 'skills-lib.sh');

/**
 * The destinations under a given HOME, in the order skills-lib.sh names them —
 * read out of `SKILL_LINK_DESTS` rather than restated here.
 *
 * A literal copy would be a second definition of the list ADR-0016 keeps in one
 * place, and it would fail the way second copies do: silently. A destination added
 * to the shell list would be linked by the scripts and asserted by nothing, while
 * every test below kept passing over the destinations it still knew about — the
 * new one, the one most likely to be got wrong, uncovered. Reading the list means
 * a destination cannot be added without these tests following it.
 */
function destsUnder(home: string): string[] {
  const printed = spawnSync(
    'bash',
    ['-c', '. "$1"; printf "%s\\n" "${SKILL_LINK_DESTS[@]}"', 'bash', LIB],
    { encoding: 'utf8', env: { PATH: process.env.PATH ?? '', HOME: home } }
  );
  assert.equal(printed.status, 0, printed.stderr);
  const dests = printed.stdout.split('\n').filter(Boolean);
  assert.ok(
    dests.length >= 2,
    'SKILL_LINK_DESTS should name the destinations these tests compare'
  );
  return dests;
}

const homes: string[] = [];
after(() => homes.forEach((h) => rmSync(h, { recursive: true, force: true })));

function home(): string {
  const dir = mkdtempSync(join(tmpdir(), 'tituskirch-skills-link-'));
  homes.push(dir);
  return dir;
}

/**
 * Run one of the scripts with `HOME` pointed at the sandbox.
 *
 * The scripts locate the repo from their own path, so they link the real tree — only
 * the destinations move. A bare env keeps the host's own HOME out of reach.
 */
function run(script: string, at: string) {
  const result = spawnSync('bash', [join(ROOT, 'scripts', script)], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '', HOME: at }
  });
  return {
    code: result.status ?? -1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? ''
  };
}

/** What each link is called: the skill's directory, which is what the script links by. */
const linkNames = () => discoverSkills(paths(ROOT)).map((s) => s.dir);

/** A skill carrying the dev-artifact dir the link tree exists to leave behind. */
function skillWithEvals(): string {
  const withEvals = discoverSkills(paths(ROOT)).find((s) =>
    existsSync(join(ROOT, 'skills', s.path, 'evals'))
  );
  assert.ok(withEvals, 'expected at least one skill to carry evals/');
  return withEvals.dir;
}

describe('skills:link destinations', () => {
  test('links every skill into every destination', () => {
    const at = home();
    const linked = run('link-skills.sh', at);
    assert.equal(linked.code, 0, linked.stderr);

    for (const dest of destsUnder(at)) {
      for (const name of linkNames()) {
        const target = join(dest, name);
        assert.ok(existsSync(target), `${target} should exist`);
      }
      // The run announces where it wrote, so a reader can tell the two apart.
      assert.ok(
        linked.stdout.includes(`${dest}:`),
        `the run should report writing to ${dest}`
      );
    }
  });

  test('a linked queue stops before mutation when its worker returns to the previous standalone release', () => {
    const at = home();
    assert.equal(run('link-skills.sh', at).code, 0);
    const [dest] = destsUnder(at);
    assert.ok(dest);
    const queue = join(dest, 'implement-issue-queue');
    const env = { ...process.env, HOME: at, ...bindRuntime(queue) };
    const cwd = join(at, 'project');
    assert.equal(spawnSync('git', ['init', '-q', cwd], { env }).status, 0);

    const old = join(at, 'previous', 'implement-issue');
    copyStandalone('work/implement-issue', old);
    const manifest = join(old, 'dependencies.tsv');
    let rows = readFileSync(manifest, 'utf8');
    for (const [helper, version] of [
      ['resolve-config', 3],
      ['work-loop', 2],
      ['worklock', 2]
    ] as const) {
      const prefix = `core\t${helper}\t`;
      rows = rows.replace(prefix + (version + 1), prefix + version);
      writeFileSync(
        join(old, 'templates', helper + '.sh'),
        `# skill-capability: ${helper} ${version}\nexit 99\n`
      );
    }
    writeFileSync(manifest, rows);
    const worker = join(dest, 'implement-issue');
    rmSync(worker, { recursive: true });
    symlinkSync(old, worker);
    for (const [helper, ...args] of [
      ['resolve-config', '--bind'],
      ['worklock', 'acquire', 'tree', 'worker'],
      ['work-loop', 'task', 'begin', 'trial']
    ]) {
      const result = spawnSync(
        'sh',
        [join(queue, 'templates', helper + '.sh'), ...args],
        { cwd, env, encoding: 'utf8' }
      );
      assert.equal(result.status, 1, result.stderr);
      assert.equal(result.stdout, '');
      assert.match(
        result.stderr,
        /implement-issue-queue -> implement-issue -> resolve-config.*incompatible runtime/
      );
      assert.ok(!result.stderr.includes(at));
      assert.equal(existsSync(join(cwd, '.git/tituskirch-skills')), false);
    }
  });

  test('leaves dev artifacts behind in every destination', () => {
    const at = home();
    assert.equal(run('link-skills.sh', at).code, 0);

    const name = skillWithEvals();
    for (const dest of destsUnder(at)) {
      const target = join(dest, name);
      assert.ok(
        lstatSync(target).isDirectory(),
        `${target} should be a link tree, not a whole-folder symlink`
      );
      const entries = readdirSync(target);
      assert.ok(
        entries.includes('SKILL.md'),
        `${target} should carry SKILL.md`
      );
      assert.ok(
        !entries.includes('evals'),
        `${target} should not carry evals/`
      );
    }
  });

  test('unlink clears every destination', () => {
    const at = home();
    assert.equal(run('link-skills.sh', at).code, 0);

    const unlinked = run('unlink-skills.sh', at);
    assert.equal(unlinked.code, 0, unlinked.stderr);
    for (const dest of destsUnder(at))
      assert.deepEqual(readdirSync(dest), [], `${dest} should be empty`);
  });

  test('unlink keeps what it did not create', () => {
    const at = home();
    assert.equal(run('link-skills.sh', at).code, 0);

    // In every destination: a real skill dir of the user's own, and a symlink
    // pointing somewhere else. Neither is ours, in either place.
    for (const dest of destsUnder(at)) {
      mkdirSync(join(dest, 'mine'));
      writeFileSync(join(dest, 'mine', 'SKILL.md'), 'mine\n');
      symlinkSync(tmpdir(), join(dest, 'elsewhere'));
    }

    assert.equal(run('unlink-skills.sh', at).code, 0);
    for (const dest of destsUnder(at))
      assert.deepEqual(
        readdirSync(dest).sort(),
        ['elsewhere', 'mine'],
        `${dest} should keep exactly what unlink did not create`
      );
  });

  test('a destination symlinked into the repo fails the run before anything is written', () => {
    const at = home();
    // The last destination is the trap, so every destination written before it is a
    // destination the guard has to have checked *before* writing any of them.
    const dests = destsUnder(at);
    const trap = dests.at(-1) as string;
    const untouched = dests.slice(0, -1);
    mkdirSync(dirname(trap), { recursive: true });
    symlinkSync(join(ROOT, 'skills'), trap);

    const linked = run('link-skills.sh', at);
    assert.equal(linked.code, 1);
    assert.match(linked.stderr, /symlink into this repo/);
    for (const dest of untouched)
      assert.ok(
        !existsSync(dest),
        `a bad destination must abort the run, not half-link it into ${dest}`
      );
    assert.equal(
      readlinkSync(trap),
      join(ROOT, 'skills'),
      'the trap symlink should be reported, not replaced'
    );
    // What the guard exists for: links landing in the repo's own skills/ tree, which
    // holds categories and nothing else.
    for (const name of linkNames())
      assert.ok(
        !existsSync(join(ROOT, 'skills', name)),
        `skills/${name} — a link was written through into the repo`
      );
  });
});

describe('skills:link ownership', () => {
  test('a link of the same name from another checkout is a conflict, and nothing is written', () => {
    const at = home();
    const elsewhere = mkdtempSync(join(tmpdir(), 'tituskirch-skills-other-'));
    homes.push(elsewhere);
    const [first, second] = destsUnder(at) as [string, string];
    const name = linkNames()[0] as string;
    mkdirSync(first, { recursive: true });
    symlinkSync(elsewhere, join(first, name));

    const out = run('link-skills.sh', at);
    assert.notEqual(out.code, 0, out.stdout);
    assert.match(out.stderr, /another install of the same name/);
    assert.equal(
      readlinkSync(join(first, name)),
      elsewhere,
      'the foreign link was replaced'
    );
    assert.equal(readdirSync(first).length, 1, 'something else was linked');
    assert.ok(!existsSync(second), 'the second destination was written to');
  });

  test('a link tree holding a foreign entry is a conflict', () => {
    const at = home();
    const elsewhere = mkdtempSync(join(tmpdir(), 'tituskirch-skills-other-'));
    homes.push(elsewhere);
    writeFileSync(join(elsewhere, 'SKILL.md'), '---\nname: x\n---\n');
    const [first] = destsUnder(at) as [string];
    const tree = join(first, skillWithEvals());
    mkdirSync(tree, { recursive: true });
    symlinkSync(join(elsewhere, 'SKILL.md'), join(tree, 'SKILL.md'));

    const out = run('link-skills.sh', at);
    assert.notEqual(out.code, 0, out.stdout);
    assert.equal(
      readlinkSync(join(tree, 'SKILL.md')),
      join(elsewhere, 'SKILL.md')
    );
  });

  test('a second run over its own links succeeds and changes nothing', () => {
    const at = home();
    assert.equal(run('link-skills.sh', at).code, 0);
    const again = run('link-skills.sh', at);
    assert.equal(again.code, 0, again.stderr);
    for (const dest of destsUnder(at)) {
      assert.deepEqual(
        readdirSync(dest).sort(),
        [...linkNames(), 'tituskirch-skills-core'].sort()
      );
    }
  });

  test('a failing discovery stops the run before any destination exists', () => {
    const at = home();
    const bin = mkdtempSync(join(tmpdir(), 'tituskirch-skills-bin-'));
    homes.push(bin);
    writeFileSync(
      join(bin, 'node'),
      '#!/bin/sh\necho "catalog unavailable" >&2\nexit 7\n',
      { mode: 0o755 }
    );
    const result = spawnSync(
      'bash',
      [join(ROOT, 'scripts', 'link-skills.sh')],
      {
        encoding: 'utf8',
        env: { PATH: `${bin}:${process.env.PATH ?? ''}`, HOME: at }
      }
    );
    assert.notEqual(result.status, 0, result.stdout);
    for (const dest of destsUnder(at))
      assert.ok(!existsSync(dest), `${dest} was created`);
  });
});

// Three things a second review reproduced at the command line: the same checkout, reached
// through a symlinked directory, was a stranger to its own links; unlink took a link the
// user had made by hand; and a renamed skill left a link pointing at nothing for good.
describe('skills:link proves whose an entry is', () => {
  const firstSkill = () => {
    const skill = discoverSkills(paths(ROOT))[0];
    assert.ok(skill);
    return skill;
  };

  test('linked twice through an alias of the checkout, and unlinked through it', () => {
    const at = home();
    const alias = join(at, 'alias-of-the-checkout');
    symlinkSync(ROOT, alias);
    const through = (script: string) =>
      spawnSync('bash', [join(alias, 'scripts', script)], {
        encoding: 'utf8',
        env: { PATH: process.env.PATH ?? '', HOME: at }
      });

    const first = through('link-skills.sh');
    assert.equal(first.status, 0, first.stderr);
    const second = through('link-skills.sh');
    assert.equal(second.status, 0, second.stderr);
    for (const dest of destsUnder(at))
      assert.ok(readdirSync(dest).length > 20, dest);

    const gone = through('unlink-skills.sh');
    assert.equal(gone.status, 0, gone.stderr);
    for (const dest of destsUnder(at))
      assert.deepEqual(readdirSync(dest), [], dest);
  });

  test('what was linked for a skill that no longer exists is taken away again', () => {
    for (const script of ['link-skills.sh', 'unlink-skills.sh']) {
      const at = home();
      assert.equal(run('link-skills.sh', at).code, 0);
      // What an earlier run left for a skill that has since been renamed: a whole-folder
      // link, and a link tree, both pointing at folders that are gone.
      for (const dest of destsUnder(at)) {
        symlinkSync(
          join(ROOT, 'skills', 'work', 'renamed-away'),
          join(dest, 'renamed-away')
        );
        mkdirSync(join(dest, 'renamed-tree'));
        symlinkSync(
          join(ROOT, 'skills', 'work', 'renamed-tree', 'SKILL.md'),
          join(dest, 'renamed-tree', 'SKILL.md')
        );
      }
      const result = run(script, at);
      assert.equal(result.code, 0, result.stderr);
      for (const dest of destsUnder(at)) {
        assert.ok(
          !existsSync(join(dest, 'renamed-tree')),
          `${script}: the dead tree is still in ${dest}`
        );
        assert.throws(
          () => lstatSync(join(dest, 'renamed-away')),
          `${script}: the dead link is still in ${dest}`
        );
      }
    }
  });

  test('a link somebody made by hand, under a name of their own, is left alone', () => {
    const at = home();
    const skill = firstSkill();
    assert.equal(run('link-skills.sh', at).code, 0);
    for (const dest of destsUnder(at))
      symlinkSync(
        join(ROOT, 'skills', skill.path),
        join(dest, 'my-own-name-for-it')
      );

    // Neither a second link run nor an unlink touches it, although it points into this repo.
    assert.equal(run('link-skills.sh', at).code, 0);
    assert.equal(run('unlink-skills.sh', at).code, 0);
    for (const dest of destsUnder(at))
      assert.deepEqual(readdirSync(dest), ['my-own-name-for-it'], dest);
  });

  test('another clone under the same name survives an unlink from this one', () => {
    const at = home();
    const skill = firstSkill();
    const other = join(at, 'another-clone', 'skills', skill.path);
    mkdirSync(other, { recursive: true });
    writeFileSync(join(other, 'SKILL.md'), '# theirs\n');
    for (const dest of destsUnder(at)) {
      mkdirSync(dest, { recursive: true });
      symlinkSync(other, join(dest, skill.name));
    }
    assert.equal(run('unlink-skills.sh', at).code, 0);
    for (const dest of destsUnder(at))
      assert.equal(readlinkSync(join(dest, skill.name)), other, dest);
  });
});

describe('skills:links:check', () => {
  const check = (at: string) => run('check-skill-links.sh', at);

  test('reports missing links and never creates either destination', () => {
    const at = home();
    const out = check(at);
    assert.equal(out.code, 1, out.stderr);
    for (const dest of destsUnder(at)) {
      for (const name of linkNames())
        assert.ok(out.stdout.includes(`${dest}: missing ${name}\n`));
      assert.ok(!existsSync(dest), dest);
    }
  });

  test('accepts a complete link install with unrelated foreign entries', () => {
    const at = home();
    assert.equal(run('link-skills.sh', at).code, 0);
    for (const dest of destsUnder(at)) mkdirSync(join(dest, 'local-only'));
    const out = check(at);
    assert.equal(out.code, 0, out.stderr);
    for (const dest of destsUnder(at)) {
      for (const name of linkNames())
        assert.ok(out.stdout.includes(`${dest}: correct ${name}\n`));
      assert.ok(
        out.stdout.includes(`${dest}: foreign local-only (unrelated)\n`)
      );
    }
  });

  test('reports stale link forms and preserves foreign conflicts and owned entries', () => {
    const at = home();
    const [first, second] = destsUnder(at) as [string, string];
    const src = join(ROOT, 'skills/repo/explain-why');
    const obsolete = join(ROOT, 'skills/repo/former-skill');
    const tree = join(second, 'explain-why');
    mkdirSync(first, { recursive: true });
    mkdirSync(tree, { recursive: true });
    symlinkSync(src, join(first, 'explain-why'));
    symlinkSync(obsolete, join(first, 'former-skill'));
    symlinkSync(
      join(ROOT, 'skills/docs/explain-why'),
      join(first, 'wrong-category')
    );
    mkdirSync(join(first, 'optimize'));
    writeFileSync(join(first, 'optimize', 'SKILL.md'), 'local\n');
    symlinkSync(
      join(ROOT, 'skills/docs/optimize-ci'),
      join(first, 'optimize-ci')
    );
    symlinkSync(
      join(at, 'another-checkout/verify-behavior'),
      join(first, 'verify-behavior')
    );
    mkdirSync(join(first, 'former-tree'));
    symlinkSync(
      join(ROOT, 'skills/repo/former-tree/SKILL.md'),
      join(first, 'former-tree/SKILL.md')
    );
    const mixed = join(second, 'optimize');
    mkdirSync(mixed);
    symlinkSync(
      join(ROOT, 'skills/repo/optimize/SKILL.md'),
      join(mixed, 'SKILL.md')
    );
    writeFileSync(join(mixed, 'local.md'), 'local\n');
    const surplus = join(second, 'verify-behavior');
    const surplusSrc = join(ROOT, 'skills/repo/verify-behavior');
    mkdirSync(surplus);
    for (const entry of readdirSync(surplusSrc))
      symlinkSync(join(surplusSrc, entry), join(surplus, entry));
    symlinkSync(join(src, 'SKILL.md'), join(tree, 'SKILL.md'));
    symlinkSync(join(src, 'evals'), join(tree, 'evals'));

    const out = check(at);
    assert.equal(out.code, 1, out.stderr);
    assert.ok(
      out.stdout.includes(
        `${first}: stale explain-why (whole-folder link includes dev artifacts)`
      )
    );
    assert.ok(
      out.stdout.includes(
        `${first}: stale former-skill (obsolete checkout link)`
      )
    );
    assert.ok(
      out.stdout.includes(`${first}: foreign wrong-category (unrelated)`)
    );
    assert.ok(out.stdout.includes(`${first}: foreign optimize (conflict:`));
    assert.ok(out.stdout.includes(`${first}: stale optimize-ci (points to`));
    assert.ok(
      out.stdout.includes(`${first}: foreign verify-behavior (conflict:`)
    );
    assert.ok(
      out.stdout.includes(
        `${first}: stale former-tree (obsolete checkout link tree)`
      )
    );
    assert.ok(
      out.stdout.includes(`${second}: foreign optimize (conflict: local.md`)
    );
    assert.ok(
      out.stdout.includes(`${second}: stale verify-behavior (surplus children)`)
    );
    assert.ok(
      out.stdout.includes(`${second}: stale explain-why (missing child`)
    );
    assert.equal(readlinkSync(join(first, 'former-skill')), obsolete);
    assert.deepEqual(readdirSync(tree).sort(), ['SKILL.md', 'evals']);
  });

  test('keeps reliable findings when the other destination points into this checkout', () => {
    const at = home();
    const [first, second] = destsUnder(at) as [string, string];
    mkdirSync(dirname(second), { recursive: true });
    symlinkSync(join(ROOT, 'skills'), second);
    const out = check(at);
    assert.equal(out.code, 2, out.stderr);
    assert.ok(
      out.stderr.includes(
        `${second}: error destination resolves into this checkout`
      )
    );
    assert.ok(out.stdout.includes(`${first}: missing explain-why`));
    assert.ok(!out.stdout.includes(`${second}:`));
    assert.ok(!existsSync(first));
  });
});
