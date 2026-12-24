// What a user installs is what the README's installer copies, not what `skills:link`
// links — and the installer copies a skill folder whole, evals/ included.
//
// One inventory judges an installation, whoever made it: every skill once, by name, with its
// entry point, every file that entry point and its reference link to, its scripts still
// executable, no second SKILL.md below a skill's root, and no manifest anywhere in it — a
// `package.json` under an installed skill is something a dependency bot opens pull requests
// for. The inventory runs three times: on a copy of the skill folders as the installer
// would make it, on that copy broken on purpose, and on what the real installer lands
// (`skills`, the skills.sh CLI, a pinned dev dependency). The third never skips: it was
// skipped in CI once, and releases shipped without the shared core.

import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import { text } from 'node:stream/consumers';
import { ROOT } from './helpers.ts';
import { discoverSkills, paths } from '../scripts/gen-skills.ts';
import { documentNames } from '../scripts/skill-dependencies.ts';

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

const nestedSkillMd = (root: string) =>
  walk(root)
    .map((f) => relative(root, f))
    .filter((f) => f.endsWith('SKILL.md') && f !== 'SKILL.md');

/** A file a package manager, a build tool or a forge treats as "a project starts here". */
const MANIFEST =
  /(^|\/)(package\.json|pnpm-workspace\.yaml|composer\.json|Cargo\.toml|go\.mod|pom\.xml|(build|settings)\.gradle(\.kts)?|pyproject\.toml|Gemfile)$|(^|\/)\.github\/workflows\//;

/**
 * The files a Markdown document links to, relative to itself. Links inside a code block or a
 * code span are examples of what a skill writes, not something its reader is sent to.
 */
const linked = (file: string) =>
  [
    ...readFileSync(file, 'utf8')
      .replace(/^(`{3,}|~{3,})[\s\S]*?^\1[ \t]*$/gm, '')
      .replace(/`[^`\n]*`/g, '')
      .matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)
  ]
    .map((match) => match[1] as string)
    .filter(
      (target) =>
        !/^[a-z]+:/i.test(target) &&
        !target.startsWith('/') &&
        !/[…<{]/.test(target)
    );

// What an installer has to land: every skill, and every core their scripts come from.
const skills = [
  ...discoverSkills(paths(ROOT)).map(({ name, path }) => ({
    name,
    source: `skills/${path}`
  })),
  ...readdirSync(join(ROOT, 'cores')).map((name) => ({
    name,
    source: `cores/${name}`
  }))
];
const dirs: string[] = [];
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

/** Everything that is wrong with an installation of all skills under `installed`. */
function problems(installed: string): string[] {
  const found: string[] = [];
  const present = existsSync(installed) ? readdirSync(installed).sort() : [];
  const expected = skills.map((s) => s.name).sort();
  for (const name of expected)
    if (!present.includes(name)) found.push(`${name}: not installed`);
  for (const name of present)
    if (!expected.includes(name))
      found.push(`${name}: installed, and no skill of this repo`);
  for (const skill of skills) {
    const dir = join(installed, skill.name);
    if (!existsSync(dir)) continue;
    const source = join(ROOT, skill.source);
    if (!existsSync(join(dir, 'SKILL.md'))) {
      found.push(`${skill.name}: no SKILL.md — the skill has no entry point`);
      continue;
    }
    for (const nested of nestedSkillMd(dir))
      found.push(`${skill.name}: a second SKILL.md at ${nested}`);
    // What the entry point and its reference send a reader to has to be there.
    for (const doc of documentNames.filter((d) => existsSync(join(dir, d))))
      for (const target of linked(join(dir, doc)))
        if (!existsSync(join(dir, dirname(doc), target)))
          found.push(
            `${skill.name}: ${doc} links to ${target}, which is not installed`
          );
    for (const f of walk(source).filter((file) => file.endsWith('.sh'))) {
      if (relative(source, f).startsWith('evals/')) continue;
      const copy = join(dir, relative(source, f));
      if (!existsSync(copy))
        found.push(`${skill.name}: ${relative(source, f)} is missing`);
      else if ((statSync(copy).mode & 0o111) !== (statSync(f).mode & 0o111))
        found.push(`${skill.name}: ${relative(source, f)} lost its mode`);
    }
    for (const f of walk(dir).map((file) => relative(dir, file)))
      if (MANIFEST.test(f)) found.push(`${skill.name}: a manifest at ${f}`);
  }
  return found;
}

/** The skill folders copied whole, one per name — what a copying installer makes. */
function copied(): string {
  const dir = mkdtempSync(join(tmpdir(), 'skills-copied-'));
  dirs.push(dir);
  for (const skill of skills)
    cpSync(join(ROOT, skill.source), join(dir, skill.name), {
      recursive: true
    });
  return dir;
}

test('no skill carries a SKILL.md below its own root', () => {
  for (const skill of skills) {
    assert.deepEqual(
      nestedSkillMd(join(ROOT, skill.source)),
      [],
      `${skill.source} — rename a fixture to SKILL.md.fixture`
    );
  }
});

describe('one inventory for every installation', () => {
  test('the skill folders, copied whole, are a sound installation', () => {
    assert.deepEqual(problems(copied()), []);
  });

  test('the installed freshness inspector keeps independent copies without provenance unknown', () => {
    const installed = copied();
    const setup = join(installed, 'update-tituskirch-skills');
    const other = mkdtempSync(join(tmpdir(), 'skills-freshness-copy-'));
    dirs.push(other);
    cpSync(setup, other, { recursive: true });
    const out = spawnSync(
      'python3',
      [
        join(setup, 'templates', 'installation.py'),
        'freshness',
        '--loaded',
        join(setup, 'SKILL.md'),
        '--loaded',
        join(other, 'SKILL.md')
      ],
      { encoding: 'utf8' }
    );
    assert.equal(out.status, 0, out.stderr);
    const results = JSON.parse(out.stdout) as Array<{
      copy: string;
      status: string;
      mismatch: boolean;
    }>;
    assert.deepEqual(
      results.map(({ copy, status, mismatch }) => ({ copy, status, mismatch })),
      [
        { copy: realpathSync(setup), status: 'unknown', mismatch: false },
        { copy: realpathSync(other), status: 'unknown', mismatch: false }
      ]
    );
  });

  test('an installation broken on purpose is not', () => {
    const [first, second, third, fourth] = skills.map((s) => s.name) as [
      string,
      string,
      string,
      string
    ];
    // No entry point.
    const a = copied();
    rmSync(join(a, first, 'SKILL.md'));
    assert.deepEqual(problems(a), [
      `${first}: no SKILL.md — the skill has no entry point`
    ]);

    // An entry point that sends its reader to a file that is not there.
    const b = copied();
    const withReference = skills.find((s) =>
      existsSync(join(ROOT, s.source, 'REFERENCE.md'))
    )?.name as string;
    rmSync(join(b, withReference, 'REFERENCE.md'));
    assert.match(
      problems(b).join('\n'),
      /links to REFERENCE\.md, which is not installed/
    );

    // A skill that was not installed at all, and a manifest that came along.
    const c = copied();
    rmSync(join(c, second), { recursive: true });
    cpSync(join(ROOT, 'package.json'), join(c, third, 'evals', 'package.json'));
    assert.deepEqual(problems(c).sort(), [
      `${second}: not installed`,
      `${third}: a manifest at evals/package.json`
    ]);

    // A script that lost its executable bit — where a skill ships one that has it.
    const executable = skills
      .flatMap((s) =>
        walk(join(ROOT, s.source))
          .filter((f) => f.endsWith('.sh') && (statSync(f).mode & 0o111) !== 0)
          .map((f) => [s.name, relative(join(ROOT, s.source), f)] as const)
      )
      .find(([, file]) => !file.startsWith('evals/'));
    if (executable) {
      const d = copied();
      spawnSync('chmod', ['-x', join(d, executable[0], executable[1])]);
      assert.deepEqual(problems(d), [
        `${executable[0]}: ${executable[1]} lost its mode`
      ]);
    }
    assert.ok(fourth);
  });

  // The suite as `npx skills add TitusKirch/skills` lands it, from this checkout.
  const landed = (source: string) => {
    const home = mkdtempSync(join(tmpdir(), 'skills-install-'));
    dirs.push(home);
    const out = spawnSync(
      join(ROOT, 'node_modules/.bin/skills'),
      ['add', source, '-g', '--skill', '*', '-a', 'codex', 'claude-code', '-y'],
      {
        cwd: home,
        encoding: 'utf8',
        timeout: 120_000,
        env: { PATH: process.env.PATH, HOME: home, DISABLE_TELEMETRY: '1' }
      }
    );
    assert.equal(out.error, undefined, 'the skills CLI did not start');
    assert.equal(out.status, 0, out.stdout + out.stderr);
    return home;
  };
  const checked = async (home: string, skill: string) => {
    const child = spawn(
      'sh',
      [join(skill, 'templates/check-dependencies.sh'), skill],
      {
        stdio: ['ignore', 'ignore', 'pipe'],
        env: { PATH: process.env.PATH, HOME: home }
      }
    );
    const [stderr] = await Promise.all([
      text(child.stderr),
      once(child, 'close')
    ]);
    return { status: child.exitCode, stderr };
  };

  test('the README installer lands exactly that, and every skill finds its core', async () => {
    const home = landed(ROOT);
    assert.deepEqual(problems(join(home, '.agents/skills')), []);
    const results = await Promise.all(
      skills
        .map(({ name }) => join(home, '.agents/skills', name))
        .filter((dir) =>
          existsSync(join(dir, 'templates/check-dependencies.sh'))
        )
        .map(async (dir) => [basename(dir), await checked(home, dir)] as const)
    );
    const broken = results
      .filter(([, result]) => result.status !== 0)
      .map(([name]) => name);
    // Its forgemap is an external skill that nobody installs with this suite.
    assert.deepEqual(broken, ['supervise-workspace']);
  });

  test('without its manifest entry the core stays behind, and the skill says how to add it', async () => {
    const source = mkdtempSync(join(tmpdir(), 'skills-source-'));
    dirs.push(source);
    for (const part of ['.claude-plugin', 'skills', 'cores'])
      cpSync(join(ROOT, part), join(source, part), { recursive: true });
    const manifest = join(source, '.claude-plugin/plugin.json');
    const plugin = JSON.parse(readFileSync(manifest, 'utf8'));
    plugin.skills = plugin.skills.filter(
      (path: string) => !path.startsWith('./cores/')
    );
    writeFileSync(manifest, JSON.stringify(plugin));
    const home = landed(source);
    assert.deepEqual(problems(join(home, '.agents/skills')), [
      'tituskirch-skills-core: not installed'
    ]);
    const add =
      /Run npx skills add TitusKirch\/skills --skill tituskirch-skills-core( -g)?, or/;
    const installed = join(home, '.agents/skills/implement-issue');
    const user = await checked(home, installed);
    assert.equal(user.status, 1);
    assert.equal(add.exec(user.stderr)?.[1], ' -g');

    const project = join(home, 'shop/.agents/skills/implement-issue');
    cpSync(installed, project, { recursive: true });
    const scoped = add.exec((await checked(home, project)).stderr);
    assert.ok(scoped);
    assert.equal(scoped[1], undefined);
  });

  // mise links `path = "cores/*"`: every folder there that holds a SKILL.md, under its own name.
  test('every core is a skill folder that mise can link', () => {
    for (const name of readdirSync(join(ROOT, 'cores')))
      assert.match(
        readFileSync(join(ROOT, 'cores', name, 'SKILL.md'), 'utf8'),
        new RegExp(`^---\\nname: ${name}\\ndescription: \\S`)
      );
  });
});
