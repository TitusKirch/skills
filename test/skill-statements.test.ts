// Single statements in skill text that had drifted from what they describe.
//
// None of these is a recipe, and each was wrong for a while without anything failing: a
// config example the schema rejects, a validator installed from a moving branch, a count
// of root keys two keys short. Each is held to its source here, so the next drift is a red
// test instead of a sentence somebody happens to read.

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { Ajv2020, type AnySchema } from 'ajv/dist/2020.js';
import { ROOT } from './helpers.ts';

const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');
const schema = JSON.parse(
  read('tituskirch-skills.schema.json')
) as AnySchema & {
  properties: Record<string, Record<string, unknown>>;
};
const validate = new Ajv2020({ strict: false, allErrors: true }).compile(
  schema
);

/** Every fenced JSON block of a file that parses and looks like a whole config. */
function configs(path: string): unknown[] {
  const found: unknown[] = [];
  for (const [, body] of read(path).matchAll(/```jsonc?\n([\s\S]*?)```/g)) {
    try {
      const value = JSON.parse(body as string) as Record<string, unknown>;
      // A whole config: a root key of the schema at its top level. A fragment that shows
      // one section's inside is not one. A unit result shares `issue` and `pr` with the
      // root keys, and so does a consensus worker's result; its `station` or `phase` says
      // it is a report, not a config.
      if (
        !('station' in value) &&
        !('phase' in value) &&
        Object.keys(value).some((key) => key in schema.properties)
      )
        found.push(value);
    } catch {
      // Not JSON as it stands — a fragment with comments or an ellipsis.
    }
  }
  return found;
}

// Without a lockfile `cargo test --locked` stops before any test, and a library may commit none.
describe('the gate detected for a Cargo project', () => {
  it('is locked only where the lockfile is committed', () => {
    const block = read('scripts/verify-block.md');
    assert.match(
      block,
      /\| `Cargo\.toml`[^|]*\| `cargo test \[--locked\]` +\|/
    );
    assert.match(block, /`--locked` only with a committed `Cargo\.lock`/);
  });
});

// Yarn 1 takes `--immutable` without a word and rewrites the lockfile it should have refused.
describe('the install of a committed lockfile', () => {
  it('has the flag of each Yarn major', () => {
    const block = read('scripts/verify-block.md');
    assert.match(
      block,
      /\| `yarn\.lock`, Yarn 1 +\| `yarn install --frozen-lockfile` +\|/
    );
    assert.match(
      block,
      /\| `yarn\.lock`, Yarn 2\+ +\| `yarn install --immutable` +\|/
    );
  });
});

// The runner compares two lockfiles, and neither says what an installation was made from. pnpm's
// own copy does not either: a filtered or a production install writes another one.
describe('an installation that is reused', () => {
  it('is left out where the lockfile or a dependency declaration changed, in every skill that carries the runner', () => {
    const [, base = ''] = read('scripts/verify-block.md').split(
      /<!-- verify:(?:base|isolated) -->/
    );
    assert.match(
      base.replaceAll(/\s+/g, ' '),
      /changed the lockfile or a dependency declaration since the last install, pass no `--deps`: install in the same command/
    );
  });
});

describe('a config a skill shows is one the schema accepts', () => {
  const files = ['repo', 'work', 'docs', 'meta'].flatMap((category) =>
    readdirSync(join(ROOT, 'skills', category)).flatMap((skill) =>
      ['SKILL.md', 'REFERENCE.md']
        .map((file) => join('skills', category, skill, file))
        .filter((path) => {
          try {
            read(path);
            return true;
          } catch {
            return false;
          }
        })
    )
  );

  it('finds the examples it is here for', () => {
    assert.ok(
      configs('skills/work/implement-issue/REFERENCE.md').length > 0,
      'the work-loop reference shows no whole config any more'
    );
  });

  for (const path of files) {
    const shown = configs(path);
    if (shown.length === 0) continue;
    it(`${path}: ${shown.length} example(s)`, () => {
      for (const config of shown)
        assert.ok(
          validate(config),
          `${JSON.stringify(config).slice(0, 120)}… — ${(validate.errors ?? [])
            .map((e) => `${e.instancePath} ${e.message}`)
            .join(' | ')}`
        );
    });
  }
});

describe('the config skill names the root keys the schema has', () => {
  // A root key that is a value several skills read — not a section of one skill, and not
  // the schema pointer or the profiles overlay.
  // A skill's section is the one kind of root key that can be switched off: an object, or
  // `false`.
  const sections = Object.entries(schema.properties)
    .filter(([, value]) => 'oneOf' in value)
    .map(([key]) => key);
  const facts = Object.keys(schema.properties).filter(
    (key) => !sections.includes(key) && !['$schema', 'profiles'].includes(key)
  );

  for (const path of [
    'skills/meta/configure-tituskirch-skills/SKILL.md',
    'skills/meta/configure-tituskirch-skills/REFERENCE.md'
  ])
    it(path, () => {
      const sentence = read(path)
        .split('\n')
        .find((line) => /keys live at the (repo )?root/.test(line));
      assert.ok(sentence, 'the sentence about root keys is gone');
      for (const key of facts)
        assert.ok(
          sentence.includes(`\`${key}\``),
          `the root key ${key} is not named: ${sentence.slice(0, 160)}`
        );
    });
});

describe('the validator a skill installs is the one the conformance gate pins', () => {
  const pin = /^VALIDATOR='([^']+)'/m.exec(
    read('scripts/check-conformance.sh')
  );
  const module = /^VALIDATOR_MODULE='([^']+)'/m.exec(
    read('scripts/check-conformance.sh')
  );
  const reference = read('skills/meta/validate-skills/REFERENCE.md');

  it('by the same release', () => {
    assert.ok(pin && module);
    assert.ok(
      reference.includes(`'${pin[1]}'`),
      `no ${pin[1]} in the reference`
    );
    assert.ok(
      reference.includes(`python -m ${module[1]} validate`),
      'the reference calls another entry point than the gate'
    );
  });

  it('never from a moving branch', () => {
    assert.doesNotMatch(reference, /(pip install|--from) "?git\+https:/);
  });

  it('and the recipe prints the version that ran', () => {
    assert.match(reference, /m\.version\("skills-ref"\)/);
  });
});

describe('statements that named a state the repo has left', () => {
  it('prune-branches does not call itself GitHub-only', () => {
    assert.doesNotMatch(read('skills/repo/prune-branches/SKILL.md'), /\(v1\)/);
  });

  it('validate-skills counts no generated artifacts', () => {
    assert.doesNotMatch(
      read('skills/meta/validate-skills/REFERENCE.md'),
      /\b(six|seven|eight) artifacts\b/
    );
  });

  it('compact-readme does not claim the README is excluded from the formatter', () => {
    // This repo's own staged-files task formats README.md like any other Markdown file.
    assert.doesNotMatch(
      read('skills/docs/compact-readme/SKILL.md'),
      /excludes it in `lint-staged\.config\.js`/
    );
    assert.doesNotMatch(read('lint-staged.config.js'), /README/);
  });

  it('decide asks the decisions it collected, with or without an engine', () => {
    assert.doesNotMatch(
      read('skills/work/decide/SKILL.md'),
      /form the (likely )?questions from the context/
    );
  });
});

describe('what the repo says about itself is what its files hold', () => {
  it('the README does not say that no code ships', () => {
    assert.doesNotMatch(read('README.md'), /No runtime code\./);
    // …and every script the instruction file names as shipping is there.
    const named = read('AGENTS.md').match(/`scripts\/[a-z-]+\.sh`/g) ?? [];
    assert.ok(named.length >= 3, 'AGENTS.md names no shipped scripts any more');
    for (const path of named)
      assert.ok(read(path.slice(1, -1)).length > 0, path);
  });

  it('the instruction file names no pnpm setting the repo does not set', () => {
    assert.match(
      (JSON.parse(read('package.json')) as { packageManager: string })
        .packageManager,
      /^pnpm@/
    );
    if (/packageManagerStrict/.test(read('AGENTS.md')))
      assert.match(read('pnpm-workspace.yaml'), /^packageManagerStrict:/m);
  });

  it('a concept page counts no skills', () => {
    // The number of skills changes with every addition; a count in prose is stale with
    // the next one while the sentence around it still reads true.
    const count =
      /\b(?:the other|all|these|of the) (?:(?:twen|thir|for)ty(?:-[a-z]+)?|[a-z]+teen|eleven|twelve|\d+) skills\b/i;
    for (const name of readdirSync(join(ROOT, 'docs/1.concepts')))
      assert.doesNotMatch(read(join('docs/1.concepts', name)), count, name);
  });

  it('a relationship the interplay page calls mutual is one both skills state', () => {
    const page = read('docs/1.concepts/1.skill-interplay.md');
    const where = (skill: string) =>
      ['repo', 'work', 'docs', 'meta']
        .map((category) => join('skills', category, skill, 'SKILL.md'))
        .find((path) => {
          try {
            return read(path).length > 0;
          } catch {
            return false;
          }
        }) as string;
    for (const [, a, b] of page.matchAll(
      /^\| `([a-z-]+)` ↔ `([a-z-]+)` +\|[^\n]*each names the other/gm
    )) {
      assert.ok(
        read(where(a as string)).includes(b as string),
        `${a} does not name ${b}`
      );
      assert.ok(
        read(where(b as string)).includes(a as string),
        `${b} does not name ${a}`
      );
    }
    // The one that used to claim it: only one of the two names its sibling.
    assert.ok(
      read(where('write-agent-instructions')).includes('write-contributing')
    );
  });
});

describe('no skill pre-approves a command headed by a shell', () => {
  // The shipped scripts are run as `sh <skill>/templates/….sh`. A rule that covered that
  // call would be headed by `sh` and match the same file name anywhere (ADR-0043); the
  // one who runs unattended grants the scripts by their installed path instead.
  it('in its allowed-tools', () => {
    for (const category of ['repo', 'work', 'docs', 'meta'])
      for (const skill of readdirSync(join(ROOT, 'skills', category))) {
        let text: string;
        try {
          text = read(join('skills', category, skill, 'SKILL.md'));
        } catch {
          continue;
        }
        const frontmatter = text.slice(0, text.indexOf('\n---', 4));
        assert.doesNotMatch(
          frontmatter,
          /^\s*- Bash\((?:sh|bash|zsh|dash|env)\b/m,
          `${category}/${skill} pre-approves a shell-headed command`
        );
      }
  });

  it('and the contract says who grants the shipped scripts instead', () => {
    const contract = read('skills/README.md');
    assert.match(contract, /No skill pre-approves the scripts it ships/);
    assert.match(
      contract,
      /grants the scripts themselves, by the path they are installed at/
    );
    for (const script of [
      'resolve-config.sh',
      'worklock.sh',
      'verify-run.sh',
      'work-loop.sh'
    ])
      assert.ok(
        contract.includes(`templates/${script}`),
        `the contract does not name ${script}`
      );
  });
});
