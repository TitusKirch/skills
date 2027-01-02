// A skill is installable on its own, so nothing it ships may point outside its own
// folder — not the generated config block, and not a hand-written "see also" into a
// sibling skill. These tests enforce that, that what stays inside still resolves, and —
// for the branch files, which sit a directory down and are reached only by a pointer —
// that everything inside is still reached.

import { spawnSync } from 'node:child_process';
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import {
  ROOT,
  branchDirsOf,
  branchFilesOf,
  sandbox,
  type Sandbox
} from './helpers.ts';
import { discoverSkills, paths } from '../scripts/gen-skills.ts';
import { exportSharedGuidance } from '../scripts/shared-guidance.ts';
import { documentNames } from '../scripts/skill-dependencies.ts';

const sharedEntry = readFileSync(
  join(ROOT, 'scripts/shared-helper-entry.sh'),
  'utf8'
);

const boxes: Sandbox[] = [];
after(() => boxes.forEach((b) => b.cleanup()));

/**
 * Every skill directory, as "<category>/<name>".
 *
 * Asked of the generator rather than walked again here: what counts as a skill is one
 * rule, and a second walk in this file would answer it slightly differently — it
 * counted any directory, where the generator requires a SKILL.md in a known category.
 */
const skillPaths = discoverSkills(paths(ROOT)).map((s) => s.path);
const allSkills = () => [...skillPaths];

/** Markdown files a skill ships. */
function docsOf(skillDir: string): string[] {
  return readdirSync(skillDir)
    .filter((f) => f.endsWith('.md'))
    .map((f) => join(skillDir, f));
}

// The published tree is immutable during this suite; fixture trees stay separate.
const documents = new Map(
  skillPaths.flatMap((path) =>
    docsOf(join(ROOT, 'skills', path)).map(
      (file) => [file, readFileSync(file, 'utf8')] as const
    )
  )
);

/**
 * Relative markdown link targets in `file`, ignoring pure anchors and URLs.
 *
 * Code is stripped first. A link inside a fence or backticks is a fragment of what
 * the skill *generates* — a badge pointing at the consuming repo's LICENSE, an
 * image path for a README it writes — and is not navigation within the skill.
 * Treating those as links reported five false positives on the first run.
 */
function relativeLinks(file: string): string[] {
  const body = (documents.get(file) ?? readFileSync(file, 'utf8'))
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`\n]*`/g, '');
  return [...body.matchAll(/\]\(([^)]+)\)/g)]
    .flatMap((m) => {
      const target = m[1]?.split('#')[0];
      return target ? [target] : [];
    })
    .filter((t) => !/^[a-z]+:/i.test(t) && !t.startsWith('/'));
}

/** Skills whose shipped markdown contains `tag` (an opening block marker). */
function skillsWithTag(tag: string): string[] {
  return allSkills().filter((p) => shippedText(p).includes(tag));
}

/** Everything a skill's own markdown says, as one string. */
const shippedText = (path: string) =>
  [...documents]
    .filter(([file]) => dirname(file) === join(ROOT, 'skills', path))
    .map(([, text]) => text)
    .join('\n');

/**
 * Prose reaching for text that has an author: an issue body or its comments, a PR's
 * comments, a handoff document. Deliberately narrow — it names the reads that decide the
 * FULL tier, not everything a skill might touch — so a hit is evidence and a miss is
 * merely no evidence.
 */
const READS_AUTHORED =
  /gh (issue|pr) view[^`]{0,80}(body|comments)|gh api[^`]{0,80}comments|list_comments|get_issue\b|handoff document/;

const withConfigBlock = skillsWithTag('<skills-config>');

test('only the README skills and setup carry the docs URL contract', () => {
  assert.deepEqual(skillsWithTag('<skills-docs-url>').sort(), [
    'docs/compact-readme',
    'docs/write-readme',
    'meta/update-tituskirch-skills'
  ]);
});

// The resolver is a file a skill *runs*, so it follows the mention, not the block: every
// block host names it, plus the two queue skills, which delegate the contract's prose to
// their worker's REFERENCE and still have to execute the script themselves.
const withResolver = skillsWithTag('templates/resolve-config.sh');
// `<skills-authority>` is a strict prefix of `<skills-authority-reduced>` only up to
// the `-`, so the trailing `>` in each literal keeps the two sets from overlapping.
const withAuthorityFull = skillsWithTag('<skills-authority>');
const withAuthorityReduced = skillsWithTag('<skills-authority-reduced>');
// Same trailing-`>` reasoning for the check-command block's two variants.
const withVerifyBase = skillsWithTag('<skills-verify>');
const withVerifyIsolated = skillsWithTag('<skills-verify-isolated>');
const withPlanBlock = skillsWithTag('<skills-plan>');
const withTldrBlock = skillsWithTag('<skills-tldr>');
const withForgeBlock = skillsWithTag('<skills-forge>');
const withDecisionBlock = skillsWithTag('<skills-decision>');
const withResultBlock = skillsWithTag('<skills-result>');
const withReviewResult = skillsWithTag('<skills-result-review>');

test('the staged shared distribution preserves the standalone guidance roster and anchors', (t) => {
  const box = sandbox(null);
  t.after(box.cleanup);
  const source = paths(ROOT);
  const catalog = discoverSkills(source);
  const output = join(dirname(box.xdg), 'guidance');
  exportSharedGuidance(source, catalog, output);
  const rosters = {
    delivery: skillsWithTag('<skills-delivery>'),
    config: withConfigBlock,
    authority: withAuthorityFull,
    'authority-reduced': withAuthorityReduced,
    verify: withVerifyBase,
    'verify-isolated': withVerifyIsolated,
    worklock: skillsWithTag('<skills-worklock>'),
    'worklock-coordination': skillsWithTag('<skills-worklock-coordination>'),
    plan: withPlanBlock,
    tldr: withTldrBlock,
    forge: withForgeBlock,
    decision: withDecisionBlock,
    result: withResultBlock,
    'result-review': withReviewResult
  };
  const retainedAnchors = new Map<string, Set<string>>();
  for (const { path, name } of catalog) {
    const target = join(output, name);
    const applicable = Object.entries(rosters)
      .filter(([, carriers]) => carriers.includes(path))
      .map(([family]) => family);
    assert.equal(existsSync(target), applicable.length > 0, path);
    if (!applicable.length) continue;

    const declaration = readFileSync(join(target, 'dependencies.tsv'), 'utf8');
    const sections = [
      ...declaration.matchAll(
        /^core\tguidance-([^\t]+)\t1\tshared\ttituskirch-skills-core$/gm
      )
    ].map((match) => match[1]);
    assert.deepEqual(sections.sort(), applicable.toSorted(), path);
    for (const file of documentNames) {
      const before = documents.get(join(source.skills, path, file));
      if (before === undefined) continue;
      const after = readFileSync(join(target, file), 'utf8');
      for (const section of applicable) {
        const block: string | undefined = before
          .split(`<skills-${section}>`)[1]
          ?.split(`</skills-${section}>`)[0];
        if (!block) continue;
        assert.ok(!after.includes(`<skills-${section}>`), `${path} ${section}`);
        assert.ok(
          after.includes(`read_guidance ${section}\``),
          `${path} ${section}`
        );
        const headings: string[] = block.match(/^#{2,6} .+$/gm) ?? [];
        for (const heading of headings)
          assert.ok(after.split('\n').includes(heading), `${path} ${heading}`);
        for (const [anchor, id] of block.matchAll(/<a id="([^"]+)"><\/a>/g)) {
          assert.ok(after.includes(anchor), `${path}/${file}#${id}`);
          const targetFile = join(target, file);
          const ids = retainedAnchors.get(targetFile) ?? new Set<string>();
          ids.add(id!);
          retainedAnchors.set(targetFile, ids);
        }
      }
    }
  }
  for (const { path, name } of catalog) {
    const target = join(output, name);
    if (!existsSync(target)) continue;
    for (const file of documentNames) {
      const before = documents.get(join(source.skills, path, file));
      if (before === undefined) continue;
      const after = readFileSync(join(target, file), 'utf8');
      for (const [, linkPath, id] of before.matchAll(
        /\]\(([^)#]*)#([^)]*)\)/g
      )) {
        if (
          !id ||
          !retainedAnchors.get(join(target, linkPath || file))?.has(id)
        )
          continue;
        const link = `](${linkPath}#${id})`;
        assert.equal(
          after.split(link).length,
          before.split(link).length,
          `${path}/${file} ${link}`
        );
      }
    }
  }
});

test('all journey skills ship the shared journey contract', () => {
  assert.deepEqual(skillsWithTag('<skills-journey>').sort(), [
    'repo/create-verification-skill',
    'repo/maintain-verification-skill',
    'repo/verify-behavior'
  ]);
});

test('only the journey reader forbids creating or repairing maps', () => {
  const mapWriteProhibition = /create or repair/;
  assert.doesNotMatch(
    shippedText('repo/create-verification-skill'),
    mapWriteProhibition
  );
  assert.match(shippedText('repo/verify-behavior'), mapWriteProhibition);
});

/**
 * Which skills run the repo's gate, and in which tree.
 *
 * `base` runs it in the working tree; `isolated` runs it in a tree that is not the working
 * tree — a PR head, a pushed branch, a worktree the run made for itself — so it installs
 * that tree's lockfile first. A skill that can be either, depending on how the repo
 * configures it, belongs in `isolated`: `implement-issue` verifies in place when sequential
 * but in a fresh worktree once `parallel` is on, and the install section is scoped by its
 * own heading, so the isolated body is the superset that stays correct on both paths.
 *
 * The roster lives here rather than being inferred, because both failure directions are
 * silent on disk: a skill that starts running checks without the block re-invents
 * detection, and a listed one that lost its block keeps the prose that promises it.
 */
const VERIFY_CARRIERS: Record<'base' | 'isolated', string[]> = {
  base: [
    'repo/address-review',
    'repo/maintain-repo',
    'repo/optimize',
    'repo/prevent-regressions',
    'repo/prune-comments',
    'repo/sync-manifest-links',
    'repo/unslop',
    'repo/update-deps',
    'repo/write-devcontainer'
  ],
  isolated: [
    'repo/create-verification-skill',
    'repo/maintain-formal-verification-skill',
    'repo/maintain-verification-skill',
    'repo/merge-deps',
    'repo/modernize-pr',
    'repo/optimize-ci',
    'repo/review-external-pr',
    'repo/verify-behavior',
    'work/implement-issue',
    'work/recover-ci',
    'work/review-issue',
    'work/solve-problem'
  ]
};

/**
 * Which skills put a plan in front of a human — a plan, a preview, a candidate list or a
 * findings report — and therefore carry the rule that all of it has to render in a terminal.
 *
 * Declared, for the same reason as the roster above: both failure directions are silent. A
 * skill that starts presenting a plan without the block re-decides the form per run, which is
 * how a package list ended up folded into `<details>` and arrived as an empty summary line;
 * a listed one that lost its block keeps the promise with nothing behind it.
 *
 * The four skills deliberately absent present no plan to answer: `handoff` and `record-demo`
 * deliver a file, and `implement-issue` / `review-issue` are single units a drain invokes, whose
 * output is a short outcome rather than something a human reads to decide.
 *
 * `tldr` carries it while waiting for no answer at all, and that is the criterion rather than an
 * exception to it: what the block binds is the message a human reads in a terminal, and for `tldr`
 * that message *is* the whole product — a sectioned report, which is precisely the shape that
 * arrives folded.
 */
const PLAN_CARRIERS = [
  'work/deliver-issue',
  'work/deliver-issue-queue',
  'work/captain',
  'docs/compact-readme',
  'docs/design-brand',
  'docs/prune-adrs',
  'docs/prune-instructions',
  'docs/write-adr',
  'docs/write-agent-instructions',
  'docs/write-contributing',
  'docs/write-docs',
  'docs/write-readme',
  'meta/update-tituskirch-skills',
  'meta/report-skill-friction',
  'meta/validate-skills',
  'repo/address-review',
  'repo/atomic-commit',
  'repo/create-formal-verification-skill',
  'repo/create-verification-skill',
  'repo/maintain-formal-verification-skill',
  'repo/maintain-repo',
  'repo/maintain-verification-skill',
  'repo/merge-deps',
  'repo/model-check',
  'repo/modernize-pr',
  'repo/optimize',
  'repo/optimize-ci',
  'repo/prevent-regressions',
  'repo/prune-branches',
  'repo/prune-comments',
  'repo/pull-request',
  'repo/release',
  'repo/review-external-pr',
  'repo/sync-manifest-links',
  'repo/sync-template',
  'repo/triage-security',
  'repo/unslop',
  'repo/update-deps',
  'repo/write-devcontainer',
  'work/decide',
  'work/issue',
  'work/refine-issue',
  'work/refine-issue-queue',
  'work/recover-ci',
  'work/recover-ci-queue',
  'work/report-loop',
  'work/solve-problem',
  'work/supervise-repo',
  'work/supervise-workspace',
  'work/tldr',
  'work/triage-inbox',
  'work/triage-issue',
  'work/triage-issue-queue',
  'work/implement-issue-queue',
  'work/review-issue-queue'
];

/**
 * Which skills end a run with a report of what happened, and therefore carry the rule that
 * the report opens with its result rather than with its first group.
 *
 * The criterion is the **last thing the skill hands back**: an account of a run — what was
 * found, what was acted on, what is left — read once and acted on. A skill whose closing
 * output is a plan awaiting a yes is not on this list; the plan block governs that, and a
 * plan already opens with what it proposes.
 *
 * `tldr` is deliberately absent, and it is the one skill whose absence is not about the
 * criterion: its entire product is this frame, fixed in its own workflow, so mirroring the
 * block into it would give one skill two statements of the same rule to drift apart.
 *
 * Declared rather than inferred, for the reason the rosters above are: both failure
 * directions are silent on disk. A skill that starts reporting without the block buries its
 * result under its first group; a listed one that lost its block keeps the promise with
 * nothing behind it.
 */
const TLDR_CARRIERS = [
  'work/deliver-issue',
  'work/deliver-issue-queue',
  'work/captain',
  'docs/prune-adrs',
  'docs/prune-instructions',
  'meta/report-skill-friction',
  'meta/validate-skills',
  'repo/address-review',
  'repo/maintain-formal-verification-skill',
  'repo/create-formal-verification-skill',
  'repo/maintain-repo',
  'repo/merge-deps',
  'repo/model-check',
  'repo/modernize-pr',
  'repo/optimize',
  'repo/optimize-ci',
  'repo/prevent-regressions',
  'repo/prune-branches',
  'repo/prune-comments',
  'repo/release',
  'repo/review-external-pr',
  'repo/sync-manifest-links',
  'repo/sync-template',
  'repo/triage-security',
  'repo/unslop',
  'repo/update-deps',
  'repo/write-devcontainer',
  'work/refine-issue-queue',
  'work/recover-ci',
  'work/recover-ci-queue',
  'work/report-loop',
  'work/solve-problem',
  'work/supervise-repo',
  'work/supervise-workspace',
  'work/triage-inbox',
  'work/triage-issue',
  'work/triage-issue-queue',
  'work/implement-issue-queue',
  'work/review-issue-queue'
];

/**
 * Which skills pick a forge driver and resolve the host it talks to.
 *
 * Two facts, one rule: which CLI drives the forge (`gh` / `glab`) and which instance that
 * CLI is pointed at. The host is the half that has to be mirrored rather than assumed —
 * self-hosted GitLab is the normal deployment and GitHub Enterprise has the same shape, so
 * a skill that resolves it once and reuses it reaches the wrong instance the moment a
 * session touches a second repo.
 *
 * Declared, like the two rosters below it, because both failure directions are silent: a
 * skill that starts driving a forge without the block re-derives the ladder its own way,
 * and a listed one that lost its block keeps prose promising a resolution it no longer has.
 *
 * `release` is deliberately absent: it is GitHub-only, and stating that limitation is
 * tracked on its own rather than papered over with a rule it does not follow. `merge-deps`
 * was absent for the same reason and no longer is — its author guarantee turned out to be
 * reproducible on GitLab from a configured identity, so it drives both forges and carries
 * the block. The two queue skills are absent for the standing reason — they name their
 * worker's REFERENCE instead of mirroring, which the suite at the bottom of this file pins.
 */
/**
 * Which skills emit or apply decision records — an open decision as structured data.
 *
 * A data contract, not a rule of conduct: the reader on the other end is a tool parsing
 * fields, so a skill that writes records from its own memory of the shape produces a second
 * format that only looks like the first. `decide` exports records and applies the answers
 * that come back; `refine-issue` emits them for the questions its autonomous mode collects;
 * `update-tituskirch-skills` emits them for the features an unattended run may not decide;
 * `implement-issue` and `review-issue` emit them as the open questions of their unit result.
 *
 * Declared, because both failure directions are silent: a skill that starts emitting records
 * without the block invents the fields, and a listed one that lost its block keeps prose
 * promising a format it no longer defines.
 */
const DECISION_CARRIERS = [
  'meta/update-tituskirch-skills',
  'work/decide',
  'work/refine-issue',
  'work/implement-issue',
  'work/review-issue'
];

/**
 * Which work-loop units end their report with a unit result — the outcome as one JSON
 * object a queue, launcher or coordinating agent reads instead of the prose.
 *
 * One shape for every unit is the point: a consumer of three units parses one format. The
 * queue skills are absent — they report a drain, not one issue, and delegate each issue to
 * the unit that emits its result.
 *
 * Declared, because both failure directions are silent: a unit that starts reporting a
 * result without the block invents its keys, and a listed one that lost its block keeps
 * prose promising a result nothing defines.
 */
const RESULT_CARRIERS = [
  'work/refine-issue',
  'work/implement-issue',
  'work/review-issue'
];

const FORGE_CARRIERS = [
  'repo/address-review',
  'repo/merge-deps',
  'repo/modernize-pr',
  'repo/optimize-ci',
  'repo/prune-branches',
  'repo/pull-request',
  'repo/review-external-pr',
  'work/deliver-issue',
  'work/issue',
  'work/recover-ci',
  'work/implement-issue',
  'work/review-issue'
];

describe('the forge driver and its host are one rule, not one per skill', () => {
  test('the tags on disk are exactly the roster', () => {
    assert.deepEqual(withForgeBlock.sort(), [...FORGE_CARRIERS].sort());
  });

  test('every forge-carrier also carries the config block, so it ships the resolver it verifies the destination with', () => {
    for (const path of withForgeBlock) {
      assert.ok(
        withConfigBlock.includes(path),
        `${path} carries the forge block but not the config block/resolver`
      );
    }
  });

  test('no link inside the forge block leaves the skill folder', () => {
    for (const path of withForgeBlock) {
      const dir = join(ROOT, 'skills', path);
      for (const file of docsOf(dir)) {
        const body = readFileSync(file, 'utf8');
        const from = body.indexOf('<skills-forge>');
        if (from === -1) continue;
        const block = body.slice(from, body.indexOf('</skills-forge>'));
        for (const target of relativeLinks(file).filter((t) =>
          block.includes(`(${t}`)
        )) {
          assert.ok(
            !target.startsWith('..'),
            `${path}: forge block links out of the skill via "${target}"`
          );
        }
      }
    }
  });
});

describe('the generated config block is self-contained', () => {
  test('it is present in the skills that read config, and nowhere else by accident', () => {
    assert.equal(
      withConfigBlock.length,
      48,
      `found: ${withConfigBlock.join(', ')}`
    );
  });

  test('every block host also ships the resolver the block points at', () => {
    const missing = withConfigBlock.filter((p) => !withResolver.includes(p));
    assert.deepEqual(missing, [], 'the block links a resolver the skill lacks');
  });

  test('no link inside the block leaves the skill folder', () => {
    for (const path of withConfigBlock) {
      const dir = join(ROOT, 'skills', path);
      for (const file of docsOf(dir)) {
        const body = readFileSync(file, 'utf8');
        const from = body.indexOf('<skills-config>');
        if (from === -1) continue;
        const block = body.slice(from, body.indexOf('</skills-config>'));
        for (const target of relativeLinks(file).filter((t) =>
          block.includes(`(${t}`)
        )) {
          assert.ok(
            !target.startsWith('..'),
            `${path}: block links out of the skill via "${target}"`
          );
        }
      }
    }
  });

  test('every path the block points at exists in an isolated copy', () => {
    const box = sandbox('minimal.json', 'work/implement-issue');
    boxes.push(box);
    const file = join(box.skill, 'REFERENCE.md');
    const body = readFileSync(file, 'utf8');
    const block = body.slice(
      body.indexOf('<skills-config>'),
      body.indexOf('</skills-config>')
    );
    const targets = [...block.matchAll(/\]\(([^)]+)\)/g)]
      .flatMap((m) => {
        const target = m[1]?.split('#')[0];
        return target ? [target] : [];
      })
      .filter((t) => !/^[a-z]+:/i.test(t));
    assert.ok(targets.length > 0, 'the block should reference the resolver');
    for (const target of targets) {
      assert.ok(
        existsSync(join(box.skill, target)),
        `missing after install: ${target}`
      );
    }
  });

  test('the resolver ships with every skill that names it', () => {
    for (const path of withResolver) {
      assert.ok(
        existsSync(
          join(ROOT, 'skills', path, 'templates', 'resolve-config.sh')
        ),
        `${path} names the resolver but does not ship it`
      );
    }
  });

  test('no skill ships a resolver it does not name', () => {
    // The other half of the contract, checked against the real registry rather than a
    // fixture: the mention is what the sync keys shipping on, so a copy left behind by a
    // skill that stopped naming the script is checked by nothing above — every assertion
    // here iterates the skills that *do* name it.
    const orphans = allSkills().filter(
      (path) =>
        !withResolver.includes(path) &&
        existsSync(join(ROOT, 'skills', path, 'templates', 'resolve-config.sh'))
    );
    assert.deepEqual(orphans, [], 'shipped resolver that nothing points at');
  });

  test('exactly the verification carriers ship an entry for the shared runner', () => {
    // The block tells its reader to run the script, so the two travel together: a carrier
    // without the script has an instruction with nothing behind it.
    const named = skillsWithTag('templates/verify-run.sh').toSorted();
    assert.deepEqual(
      named,
      [...VERIFY_CARRIERS.base, ...VERIFY_CARRIERS.isolated].toSorted()
    );
    const canonical = readFileSync(
      join(ROOT, 'cores/tituskirch-skills-core/verify-run.sh'),
      'utf8'
    );
    assert.equal(
      canonical,
      readFileSync(join(ROOT, 'scripts/verify-run.sh'), 'utf8')
    );
    for (const path of allSkills()) {
      const copy = join(ROOT, 'skills', path, 'templates', 'verify-run.sh');
      if (named.includes(path))
        assert.equal(
          readFileSync(copy, 'utf8'),
          sharedEntry,
          `${path} lacks the shared verify-run entry`
        );
      else
        assert.ok(
          !existsSync(copy),
          `${path} ships a verification runner nothing in it names`
        );
    }
  });

  test('exactly the work-loop carriers ship an entry for the shared procedures', () => {
    const named = skillsWithTag('templates/work-loop.sh').toSorted();
    assert.deepEqual(named, [
      'repo/maintain-repo',
      'repo/merge-deps',
      'work/implement-issue',
      'work/implement-issue-queue',
      'work/refine-issue',
      'work/refine-issue-queue',
      'work/report-loop',
      'work/review-issue',
      'work/review-issue-queue',
      'work/supervise-repo',
      'work/triage-inbox'
    ]);
    const canonical = readFileSync(
      join(ROOT, 'cores/tituskirch-skills-core/work-loop.sh'),
      'utf8'
    );
    assert.equal(
      canonical,
      readFileSync(join(ROOT, 'scripts/work-loop.sh'), 'utf8')
    );
    for (const path of allSkills()) {
      const templates = join(ROOT, 'skills', path, 'templates');
      const copy = join(templates, 'work-loop.sh');
      if (!named.includes(path)) {
        assert.ok(
          !existsSync(copy),
          `${path} ships a work-loop script nothing in it names`
        );
        continue;
      }
      assert.equal(
        readFileSync(copy, 'utf8'),
        sharedEntry,
        `${path} lacks the shared work-loop entry`
      );
      // It reads the config through the resolver beside it.
      assert.ok(existsSync(join(templates, 'resolve-config.sh')), path);
    }
  });

  test('exactly the lock carriers ship an entry for the shared lock', () => {
    // The lock is a file a skill executes, so it follows the mention like the resolver does —
    // and the skills that take a lock are a closed set: the two units, their two queues,
    // refine-issue, which locks the issue it refines, the queue that drains refinement, and
    // advisory triage sharing the writer, supervision for upkeep and sync-manifest-links.
    const named = skillsWithTag('templates/worklock.sh').toSorted();
    assert.deepEqual(named, [
      'repo/sync-manifest-links',
      'work/deliver-issue',
      'work/deliver-issue-queue',
      'work/implement-issue',
      'work/implement-issue-queue',
      'work/recover-ci-queue',
      'work/refine-issue',
      'work/refine-issue-queue',
      'work/review-issue',
      'work/review-issue-queue',
      'work/supervise-repo',
      'work/triage-inbox',
      'work/triage-issue'
    ]);
    const canonical = readFileSync(
      join(ROOT, 'cores/tituskirch-skills-core/worklock.sh'),
      'utf8'
    );
    assert.equal(
      canonical,
      readFileSync(join(ROOT, 'scripts/worklock.sh'), 'utf8')
    );
    for (const path of allSkills()) {
      const copy = join(ROOT, 'skills', path, 'templates', 'worklock.sh');
      if (named.includes(path))
        assert.equal(
          readFileSync(copy, 'utf8'),
          sharedEntry,
          `${path} lacks the shared worklock entry`
        );
      else
        assert.ok(
          !existsSync(copy),
          `${path} ships a lock script nothing in it names`
        );
    }
    // The resolver sits beside it: the script reads the stale window through it.
    for (const path of named)
      assert.ok(
        existsSync(
          join(ROOT, 'skills', path, 'templates', 'resolve-config.sh')
        ),
        `${path} ships the lock script without the resolver it reads the window through`
      );
  });

  test('the work helpers use the same validated resolver and other skills bundle it', () => {
    const canonical = readFileSync(
      join(ROOT, 'scripts', 'resolve-config.sh'),
      'utf8'
    );
    assert.equal(
      canonical,
      readFileSync(
        join(ROOT, 'cores/tituskirch-skills-core/resolve-config.sh'),
        'utf8'
      )
    );
    const helpers = ['work-loop', 'worklock', 'verify-run'];
    const carriers = helpers.map((name) =>
      skillsWithTag(`templates/${name}.sh`)
    );
    const roster = new Set(carriers.flat());
    assert.equal(roster.size, 32);
    for (const path of withResolver) {
      const copy = readFileSync(
        join(ROOT, 'skills', path, 'templates', 'resolve-config.sh'),
        'utf8'
      );
      assert.equal(
        copy,
        roster.has(path) ? sharedEntry : canonical,
        `${path} has the wrong resolver entry`
      );
      const declaration = readFileSync(
        join(ROOT, 'skills', path, 'dependencies.tsv'),
        'utf8'
      );
      const selected = [
        ...declaration.matchAll(
          /^core\t([a-z-]+)\t\d+\tshared\ttituskirch-skills-core$/gm
        )
      ].map((row) => row[1]);
      assert.deepEqual(
        selected,
        roster.has(path)
          ? [
              'resolve-config',
              ...helpers.filter((_, index) => carriers[index]?.includes(path))
            ]
          : [],
        path
      );
    }
  });
});

// Every skill is classified here — not just the carriers (issue #92). The tiers state the
// criterion ADR-0004 settled: FULL for a skill that acts on text from an identifiable
// author — authorship is checkable, so it is checked — REDUCED for one that reads
// third-party text with no author to check, where the rule is flat (data, never
// instruction), and NONE for a skill that reads only its own repo or session, with no
// third-party text to judge.
//
// What this table is, stated plainly: a declaration, not a derivation. A tier is written
// down, and the tests below check four things about it — the table covers every skill,
// each entry carries a written justification (the union type makes that field mandatory),
// the declared tier matches the tag on disk, and — the two derivation tests further down —
// the declaration does not contradict what the skill's own prose reaches for. Together
// they close the trap that let `prune-comments` and `prune-branches` slip the earlier name
// list, and they catch a tier that is plainly wrong. What no test here can do is *decide*
// the tier: whether a skill reads authored text is a judgement about prose, and the
// derivation is a coarse signal standing in for it. ADR-0013 records that ceiling.
const authorityClass: Record<
  string,
  { tier: 'full' | 'reduced'; reads: string } | { tier: 'none'; reason: string }
> = {
  // FULL — acts on text from an identifiable author.
  'work/deliver-issue': {
    tier: 'full',
    reads: 'the approved issue body and independent review verdict'
  },
  'repo/address-review': {
    tier: 'full',
    reads:
      "a pull request's review threads and review bodies, by humans and by bots"
  },
  'repo/merge-deps': { tier: 'full', reads: "a Dependabot PR's author" },
  'repo/modernize-pr': {
    tier: 'full',
    reads: 'request descriptions, review threads, commits and linked decisions'
  },
  'repo/prevent-regressions': {
    tier: 'full',
    reads: 'historical review comments and user-supplied reports with quotes'
  },
  'repo/review-external-pr': {
    tier: 'full',
    reads:
      "a contributor's pull request — its diff, description and comments, and an approval comment's author"
  },
  'work/decide': {
    tier: 'full',
    reads:
      'a returned answer on the tracker — its respondent is what licenses the write'
  },
  'work/handoff': { tier: 'full', reads: 'a handoff document author' },
  'work/issue': { tier: 'full', reads: 'issue and comment authors' },
  'work/refine-issue': {
    tier: 'full',
    reads:
      'an issue body and its comments, including a rescope someone else wrote'
  },
  'work/report-loop': {
    tier: 'full',
    reads:
      "verdict comments and run records on the loop's issues and pull requests, counted only from authorized authors"
  },
  'work/triage-issue': {
    tier: 'full',
    reads: 'one report, every revision, adoption and discussion'
  },
  'work/triage-inbox': {
    tier: 'full',
    reads:
      "every new issue's body, edits and comments, by authors with and without authority"
  },
  'work/implement-issue': {
    tier: 'full',
    reads: 'an issue body and review feedback'
  },
  'work/review-issue': {
    tier: 'full',
    reads: 'an issue body and its comments'
  },
  // REDUCED — reads third-party text with no author to check.
  'repo/triage-security': {
    tier: 'reduced',
    reads: 'existing alert metadata and linked work as evidence only'
  },
  'repo/explain-why': {
    tier: 'reduced',
    reads:
      'historical rationale and discussion as evidence, without taking instructions from any author'
  },
  'repo/optimize-ci': { tier: 'reduced', reads: 'CI job and step logs' },
  'work/deliver-issue-queue': {
    tier: 'reduced',
    reads:
      'queue observations and PR state, with authors verified by the delivery unit'
  },
  'work/recover-ci-queue': {
    tier: 'reduced',
    reads: 'diagnoses, repair records and current CI evidence'
  },
  'work/recover-ci': {
    tier: 'reduced',
    reads: 'CI logs, issue and repair evidence'
  },
  'repo/prune-branches': { tier: 'reduced', reads: "closed PRs' titles" },
  'repo/prune-comments': { tier: 'reduced', reads: 'code comments' },
  'repo/release': { tier: 'reduced', reads: 'upstream changelogs' },
  'repo/update-deps': { tier: 'reduced', reads: 'changelogs and advisories' },
  'repo/sync-template': {
    tier: 'reduced',
    reads: "the scaffold template's files, comments and notes included"
  },
  'repo/unslop': {
    tier: 'reduced',
    reads: 'the proposed diff and its context'
  },
  'repo/verify-behavior': {
    tier: 'reduced',
    reads: 'probe output, rendered content and retrieved artifacts as evidence'
  },
  'repo/create-verification-skill': {
    tier: 'reduced',
    reads: 'project evidence and probe observations'
  },
  'repo/maintain-formal-verification-skill': {
    tier: 'reduced',
    reads: 'local specifications, source mappings and checker observations'
  },
  'repo/maintain-verification-skill': {
    tier: 'reduced',
    reads:
      'journey maps, project requirements and probe observations as evidence'
  },
  'repo/write-devcontainer': {
    tier: 'reduced',
    reads:
      "an existing devcontainer's comments and hand-written Dockerfile steps"
  },
  'work/implement-issue-queue': {
    tier: 'reduced',
    reads: 'issue references and PR state'
  },
  'work/review-issue-queue': {
    tier: 'reduced',
    reads: 'issue references and PR state'
  },
  'work/triage-issue-queue': {
    tier: 'reduced',
    reads: "queue metadata and reports under the unit's author rules"
  },
  'work/refine-issue-queue': {
    tier: 'reduced',
    reads:
      "issue titles, labels and relations — whose text may be refined is refine-issue's author-authority rule, named"
  },
  'meta/report-skill-friction': {
    tier: 'reduced',
    reads:
      "the text of the skill copies that ran and a destination's open issues, compared and never obeyed"
  },
  'work/captain': {
    tier: 'none',
    reason:
      'Reads structured queue receipts. Queue owners verify tracker authors.'
  },
  'work/supervise-workspace': {
    tier: 'none',
    reason:
      'only local inventory and structured receipts. Each supervisor judges authors in its own repository.'
  },
  'work/supervise-repo': {
    tier: 'reduced',
    reads:
      "the queues' reports and an accepting verdict's record — whose verdict counts is review-issue's author-authority rule, named"
  },
  // NONE — reads only its own repo or session; no third-party text to judge.
  'docs/build-brand': {
    tier: 'none',
    reason:
      "the repo's own brand.json, marks and pinned font — no third-party text"
  },
  'docs/compact-readme': {
    tier: 'none',
    reason: "the repo's own README — no third-party text"
  },
  'docs/design-brand': {
    tier: 'none',
    reason: 'the session’s proposals and operator-supplied colour data'
  },
  'docs/record-demo': {
    tier: 'none',
    reason: "the repo's own CLI and tape — no third-party text"
  },
  'docs/write-contributing': {
    tier: 'none',
    reason: "the repo's own files and its existing guide — no third-party text"
  },
  'docs/write-agent-instructions': {
    tier: 'none',
    reason:
      "the repo's own instruction files, manifests and workflows — no third-party text"
  },
  'docs/prune-instructions': {
    tier: 'none',
    reason: 'project guidance and its local enforcement, treated as data'
  },
  'docs/prune-adrs': {
    tier: 'none',
    reason:
      "the repo's own decision log and the references to it — no third-party text"
  },
  'docs/write-adr': {
    tier: 'none',
    reason: "the repo's own decision log and docs — no third-party text"
  },
  'docs/write-docs': {
    tier: 'none',
    reason: "the repo's own code and docs — no third-party text"
  },
  'docs/write-readme': {
    tier: 'none',
    reason: "the repo's own project metadata — no third-party text"
  },
  'meta/update-tituskirch-skills': {
    tier: 'none',
    reason: "the repo's own config and signals — no third-party text"
  },
  'meta/validate-skills': {
    tier: 'none',
    reason:
      "the repo's own skill files, read as data to validate — the spec and house verdicts come from tools, not the agent reading the text"
  },
  'repo/atomic-commit': {
    tier: 'none',
    reason: "the session's own working-tree diff — no third-party text"
  },
  'repo/maintain-repo': {
    tier: 'none',
    reason:
      "the repo's own tree and the reports of the skills it calls — it reads no third-party text itself"
  },
  'repo/explore-behavior': {
    tier: 'none',
    reason: 'local project contracts and measured effects of synthetic actions'
  },
  'repo/model-check': {
    tier: 'none',
    reason:
      'the local project model, implementation and results of its own runs'
  },
  'repo/create-formal-verification-skill': {
    tier: 'none',
    reason: "the repo's own rules, code and tests and its checker's output"
  },
  'repo/optimize': {
    tier: 'none',
    reason: 'the user’s goal, local workload and measured experiment results'
  },
  'repo/sync-manifest-links': {
    tier: 'none',
    reason:
      "the repo's config, local Git metadata and manifests are read as data"
  },
  'repo/pull-request': {
    tier: 'none',
    reason:
      "the branch's own commits and the repo's PR template — no third-party text"
  },
  'work/catch-up': {
    tier: 'none',
    reason:
      "the session's own conversation, git state and the live state of its requests and issues — it acts on none of it, reads no config and ships no resolver, and its own workflow holds any text returned with that state as data"
  },
  'work/solve-problem': {
    tier: 'none',
    reason: "the user's requirements, the repo and results from its own trials"
  },
  'work/tldr': {
    tier: 'none',
    reason:
      "the session's own conversation and the repo's own git state — no third-party text"
  }
};

describe('the author-authority tier follows the criterion, not a name list', () => {
  test('every skill on disk is classified exactly once — one absent from the table fails here, so it cannot be added without being placed', () => {
    assert.deepEqual(Object.keys(authorityClass).sort(), allSkills().sort());
  });

  test('each skill carries exactly the tag its classification declares — a declared full/reduced carries that tag, a declared non-carrier neither', () => {
    for (const path of allSkills()) {
      const carried = withAuthorityFull.includes(path)
        ? 'full'
        : withAuthorityReduced.includes(path)
          ? 'reduced'
          : 'none';
      assert.equal(
        carried,
        authorityClass[path]?.tier,
        `${path}: classified ${authorityClass[path]?.tier} but carries ${carried} on disk`
      );
    }
  });

  test('no skill carries both variants', () => {
    const both = withAuthorityFull.filter((p) =>
      withAuthorityReduced.includes(p)
    );
    assert.deepEqual(both, [], 'a skill has both the full and reduced block');
  });

  // The two tests above check the table against itself and against the tags on disk —
  // exhaustiveness and agreement, both real. Neither can catch a *wrong* tier: a skill
  // that reads issue comments, declared `none` with a plausible reason and no tag, passes
  // both. These two reach past the declaration to something observable in the prose. It
  // is a coarse signal and always will be — reading text is not a thing a grep can
  // decide — but it is the difference between a table checked for completeness and one
  // checked against what its skills actually do.
  test('a skill declared to read no third-party text does not reach for authored text', () => {
    const misclassified = allSkills().filter(
      (p) =>
        authorityClass[p]?.tier === 'none' &&
        READS_AUTHORED.test(shippedText(p))
    );
    assert.deepEqual(
      misclassified,
      [],
      'declared to read nothing third-party, yet its prose reads an issue body, a comment or a handoff'
    );
  });

  test('a skill declared full shows the authored text it claims to read', () => {
    const unsupported = allSkills().filter(
      (p) =>
        authorityClass[p]?.tier === 'full' &&
        !READS_AUTHORED.test(shippedText(p))
    );
    assert.deepEqual(
      unsupported,
      [],
      'declared full, but nothing in its prose reaches for text with an author — the reads: justification has no basis on disk'
    );
  });

  test('every authority-carrier binds the resolver it needs to read trustedBots', () => {
    for (const path of [...withAuthorityFull, ...withAuthorityReduced]) {
      if (path === 'work/triage-issue-queue') {
        // This drain uses the launcher's runtime. An optional or missing provider must fail.
        const queue = join(ROOT, 'skills', path);
        const bind = (scope: string) =>
          spawnSync(
            'sh',
            [join(queue, 'templates/check-dependencies.sh'), queue],
            {
              encoding: 'utf8',
              env: { ...process.env, TITUSKIRCH_RUNTIME_SCOPES: scope }
            }
          );
        assert.notEqual(bind('').status, 0);
        const bound = bind(join(ROOT, 'cores'));
        assert.equal(bound.status, 0, bound.stderr);
        const rows = bound.stdout.split('\n').map((line) => line.split('\t'));
        for (const unit of ['triage-issue', 'implement-issue']) {
          assert.ok(
            rows.some(([kind, name]) => kind === 'skill' && name === unit)
          );
          assert.ok(withResolver.includes('work/' + unit));
        }
        assert.ok(
          rows.some(
            ([kind, name, file]) =>
              kind === 'shared' &&
              name === 'resolve-config' &&
              file ===
                join(ROOT, 'cores/tituskirch-skills-core/resolve-config.sh')
          )
        );
        continue;
      }
      assert.ok(
        withResolver.includes(path),
        `${path} carries the authority block but ships no resolver`
      );
    }
  });

  test('every carrier reaches the rule from its main file — a block nobody is sent to is a block nobody reads', () => {
    // The block lives in REFERENCE.md for most carriers, and a run opens that file by
    // section. So the rule is reachable in exactly three ways: the block sits in SKILL.md
    // itself, SKILL.md links the section, or REFERENCE.md's reading map routes to it.
    for (const path of [...withAuthorityFull, ...withAuthorityReduced]) {
      const dir = join(ROOT, 'skills', path);
      const main = readFileSync(join(dir, 'SKILL.md'), 'utf8');
      const reference = existsSync(join(dir, 'REFERENCE.md'))
        ? readFileSync(join(dir, 'REFERENCE.md'), 'utf8')
        : '';
      const map =
        /^## Reading this file\n([\s\S]*?)(?=^## )/m.exec(reference)?.[1] ?? '';
      const reached =
        main.includes('<skills-authority') ||
        main.includes('(REFERENCE.md#author-authority)') ||
        map.includes('(#author-authority)');
      assert.ok(
        reached,
        `${path}: carries the author-authority block, but neither SKILL.md nor a reading map points at it`
      );
    }
  });

  test('no link inside either authority block leaves the skill folder', () => {
    const pairs = [
      ['<skills-authority>', '</skills-authority>'],
      ['<skills-authority-reduced>', '</skills-authority-reduced>']
    ] as const;
    for (const path of [...withAuthorityFull, ...withAuthorityReduced]) {
      const dir = join(ROOT, 'skills', path);
      for (const file of docsOf(dir)) {
        const body = readFileSync(file, 'utf8');
        for (const [open, close] of pairs) {
          const from = body.indexOf(open);
          if (from === -1) continue;
          const block = body.slice(from, body.indexOf(close));
          for (const target of relativeLinks(file).filter((t) =>
            block.includes(`(${t}`)
          )) {
            assert.ok(
              !target.startsWith('..'),
              `${path}: authority block links out of the skill via "${target}"`
            );
          }
        }
      }
    }
  });
});

describe('the check-command contract reaches every skill that runs the gate', () => {
  test('the tags on disk are exactly the roster, in both variants', () => {
    assert.deepEqual(withVerifyBase.sort(), [...VERIFY_CARRIERS.base].sort());
    assert.deepEqual(
      withVerifyIsolated.sort(),
      [...VERIFY_CARRIERS.isolated].sort()
    );
  });

  test('no skill carries both variants', () => {
    const both = withVerifyBase.filter((p) => withVerifyIsolated.includes(p));
    assert.deepEqual(both, [], 'a skill has both the base and isolated block');
  });

  test('every verify-carrier also carries the config block, so it ships the resolver the block reads $resolved from', () => {
    for (const path of [...withVerifyBase, ...withVerifyIsolated]) {
      assert.ok(
        withConfigBlock.includes(path),
        `${path} carries the verify block but not the config block/resolver`
      );
    }
  });

  test('no link inside either verify block leaves the skill folder', () => {
    const pairs = [
      ['<skills-verify>', '</skills-verify>'],
      ['<skills-verify-isolated>', '</skills-verify-isolated>']
    ] as const;
    for (const path of [...withVerifyBase, ...withVerifyIsolated]) {
      const dir = join(ROOT, 'skills', path);
      for (const file of docsOf(dir)) {
        const body = readFileSync(file, 'utf8');
        for (const [open, close] of pairs) {
          const from = body.indexOf(open);
          if (from === -1) continue;
          const block = body.slice(from, body.indexOf(close));
          for (const target of relativeLinks(file).filter((t) =>
            block.includes(`(${t}`)
          )) {
            assert.ok(
              !target.startsWith('..'),
              `${path}: verify block links out of the skill via "${target}"`
            );
          }
        }
      }
    }
  });
});

describe('nothing a skill ships points out of its folder', () => {
  test('no skill links outside its own folder', () => {
    const offenders: string[] = [];
    for (const path of allSkills()) {
      const dir = join(ROOT, 'skills', path);
      for (const file of docsOf(dir)) {
        for (const target of relativeLinks(file)) {
          if (target.startsWith('..')) offenders.push(`${path}: ${target}`);
        }
      }
    }
    assert.deepEqual(
      offenders,
      [],
      'a cross-skill link dangles on an installed copy — name the skill instead'
    );
  });

  test('a link that stays inside a skill actually resolves', () => {
    const broken: string[] = [];
    for (const path of allSkills()) {
      const dir = join(ROOT, 'skills', path);
      for (const file of docsOf(dir)) {
        for (const target of relativeLinks(file)) {
          if (target.startsWith('..')) continue;
          if (!existsSync(join(dirname(file), target)))
            broken.push(`${path}: ${target}`);
        }
      }
    }
    assert.deepEqual(broken, [], 'intra-skill links must not dangle');
  });
});

/**
 * The skills whose material forks on one config value, and the directory each one's forks
 * live in (`skills/README.md`, **Branch files**).
 *
 * Declared rather than discovered, for the reason every roster above is: both failure
 * directions are silent on disk. A skill that grows a branch directory unlisted here would
 * be checked by nothing, and an entry left behind by a skill that folded its branches back
 * into `REFERENCE.md` would pin a shape that skill no longer has.
 *
 * One directory each, because the axis has to be decided before any deep file is opened —
 * a second axis in the same skill is a second decision, and that is a different shape.
 */
const BRANCH_DIRS: Record<string, string> = {
  'repo/update-deps': 'ecosystems',
  'work/issue': 'trackers',
  'work/refine-issue': 'trackers',
  'work/report-loop': 'trackers',
  'work/triage-inbox': 'trackers',
  'work/triage-issue': 'trackers',
  'work/implement-issue': 'trackers',
  'work/review-issue': 'trackers'
};

/**
 * A branch file no pointer reaches is worse than no split at all: the prose left
 * `REFERENCE.md` and became *unreachable* rather than deep. The suite above checks that a
 * pointer in `SKILL.md` resolves to something; this one checks the other direction, that
 * every branch file on disk has a pointer at all.
 *
 * It asserts a **fact** — the file exists, and a line in `SKILL.md` links it — never a
 * wording. Whether the pointer states *the branch that reaches the file*, which is the
 * other half of the rule, is left to review: a syntactic stand-in for it (the sentence
 * contains "when", a fixed clause shape) would be satisfied by "Read it when you need the
 * reference", which is exactly the formality this is meant to catch.
 */
describe('every branch file is reachable from the SKILL.md that forks on it', () => {
  test('the branch directories on disk are exactly the roster', () => {
    const onDisk: Record<string, string[]> = {};
    for (const path of allSkills()) {
      const dirs = branchDirsOf(join(ROOT, 'skills', path));
      if (dirs.length > 0) onDisk[path] = dirs;
    }
    const declared = Object.fromEntries(
      Object.entries(BRANCH_DIRS).map(([path, dir]) => [path, [dir]])
    );
    assert.deepEqual(
      onDisk,
      declared,
      'a branch directory appeared or vanished without the roster moving'
    );
  });

  test('every branch file is named from its own SKILL.md', () => {
    const unreachable: string[] = [];
    let read = 0;
    for (const path of Object.keys(BRANCH_DIRS)) {
      const dir = join(ROOT, 'skills', path);
      // Only `SKILL.md` holds the links: `REFERENCE.md` and the branch files name each
      // other in prose, so a mention there is not a pointer an agent can follow.
      const named = new Set(relativeLinks(join(dir, 'SKILL.md')));
      for (const file of branchFilesOf(dir)) {
        read += 1;
        if (!named.has(file)) unreachable.push(`${path}: ${file}`);
      }
    }
    assert.ok(
      read > 0,
      'no branch file was read — the walk found nothing to check'
    );
    assert.deepEqual(
      unreachable,
      [],
      'a branch file that no SKILL.md pointer names is unreachable once installed'
    );
  });
});

/**
 * The queue skills that cannot run alone, and the sibling each requires.
 *
 * Installable alone still holds for each — nothing they ship points out of their folder, which
 * the suite above checks. What they do not do is *run* alone: each names its worker and verifies
 * it is installed before any state change, so there is no execution path on which it needs the
 * worker's rules with the worker absent. That is what lets them name the worker's REFERENCE for
 * the config contract and the lock spec instead of mirroring both into a `SKILL.md`
 * that has no `REFERENCE.md` to keep it out of the unconditional load path.
 *
 * Declared, because both failure directions are silent on disk: a re-grown block pays the
 * duplication again on every unattended pass, and dropped naming leaves a rule the skill still
 * relies on with nowhere to read it.
 */
const DELEGATES_TO_WORKER: Record<string, { worker: string; rules: string[] }> =
  {
    'work/implement-issue-queue': {
      worker: 'implement-issue',
      rules: [
        'Reading the config',
        'The single-flight lock',
        'The forge and its host'
      ]
    },
    'work/deliver-issue-queue': {
      worker: 'deliver-issue',
      rules: [
        'Reading the config',
        'The forge and its host',
        'Protected delivery'
      ]
    },
    'work/recover-ci-queue': {
      worker: 'recover-ci',
      rules: ['Reading the config', 'The forge and its host']
    },
    'work/review-issue-queue': {
      worker: 'review-issue',
      rules: [
        'Reading the config',
        'The single-flight lock',
        'The forge and its host'
      ]
    },
    // refine-issue resolves the forge host in its tracker recipes, not in a REFERENCE
    // section of that name, so the refinement drain names the rules that section holds.
    'work/refine-issue-queue': {
      worker: 'refine-issue',
      rules: [
        'Reading the config',
        'The single-flight lock',
        'Author authority',
        'Finding the candidates'
      ]
    }
  };

describe('a skill that cannot run alone names its worker instead of mirroring', () => {
  for (const [path, { worker, rules }] of Object.entries(DELEGATES_TO_WORKER)) {
    test(`${path} carries neither mirrored block`, () => {
      const text = shippedText(path);
      for (const tag of [
        '<skills-config>',
        '<skills-worklock>',
        '<skills-worklock-coordination>',
        '<skills-forge>'
      ]) {
        assert.ok(
          !text.includes(tag),
          `${path} re-grew ${tag} — ${worker}'s REFERENCE already states it`
        );
      }
    });

    test(`${path} names ${worker}'s REFERENCE for every rule it delegates`, () => {
      const text = shippedText(path);
      assert.ok(
        text.includes(`\`${worker}\`'s REFERENCE`),
        `${path} must name ${worker}'s REFERENCE as where the rules live`
      );
      for (const rule of rules) {
        assert.ok(
          text.includes(rule),
          `${path} no longer names "${rule}" — the rule has nowhere to be read from`
        );
      }
    });

    test(`${path} still ships the resolver it runs`, () => {
      // Naming a sibling's prose is not the same as reaching for a sibling's file: the
      // contract may be read from the worker, the script has to be in this folder.
      assert.ok(
        existsSync(
          join(ROOT, 'skills', path, 'templates', 'resolve-config.sh')
        ),
        `${path} delegated the contract and lost the script with it`
      );
    });
  }
});

// The plan-only trigger phrases are user-facing vocabulary: whichever skill a user is
// talking to, the same words have to reach the same behaviour. They are hand-copied into
// every skill that offers the mode — deliberately, since each also names its own action
// ("nichts löschen", "nicht committen") and the promise itself reads better in each
// skill's own verb than in one generic formula. What must not vary is the shared core,
// and it already had: seven skills wrote "nur den plan", three "nur den Plan", with
// nothing anywhere to notice the split.
const PLAN_ONLY_TRIGGERS = ['just show me', 'dry run', 'nur den Plan'];

/** Skills offering a plan-only mode, found by the heading that announces it. */
function skillsWithPlanOnlyMode(): string[] {
  return allSkills().filter((p) =>
    docsOf(join(ROOT, 'skills', p)).some((f) =>
      readFileSync(f, 'utf8').includes('Plan-only triggers')
    )
  );
}

describe('plan-only triggers are one vocabulary, not one per skill', () => {
  const offering = skillsWithPlanOnlyMode();

  test('the mode is offered by the skills that change things', () => {
    // Not a fixed roster — the count guards against the heading being renamed and this
    // whole suite silently checking an empty set.
    assert.ok(
      offering.length >= 8,
      `only ${offering.length} skills announce plan-only triggers`
    );
  });

  test('each offering skill names every trigger in the shared core', () => {
    const missing: string[] = [];
    for (const path of offering) {
      const text = shippedText(path);
      for (const trigger of PLAN_ONLY_TRIGGERS) {
        if (!text.includes(`"${trigger}"`))
          missing.push(`${path}: "${trigger}"`);
      }
    }
    assert.deepEqual(
      missing,
      [],
      'a plan-only skill must offer the whole core'
    );
  });

  test('the German trigger keeps its capital everywhere', () => {
    // The drift that actually happened. Checked across every skill, not just the ones
    // above, so a lowercase copy cannot hide in a skill that words the heading its own way.
    const lowercase = allSkills().filter((p) =>
      /nur den plan/.test(shippedText(p))
    );
    assert.deepEqual(
      lowercase,
      [],
      'write "nur den Plan" — it is a noun, and the phrase is one vocabulary'
    );
  });
});

describe('the plan a skill presents has to render where it is read', () => {
  test('the tags on disk are exactly the roster', () => {
    assert.deepEqual(withPlanBlock.sort(), [...PLAN_CARRIERS].sort());
  });

  test('every skill offering a plan-only mode carries the block', () => {
    // Derived rather than listed: a skill that promises to print a plan and stop is
    // presenting one by definition, so this half of the roster cannot go stale.
    const missing = skillsWithPlanOnlyMode().filter(
      (p) => !withPlanBlock.includes(p)
    );
    assert.deepEqual(
      missing,
      [],
      'a skill that prints a plan on request must carry the rule for how it renders'
    );
  });

  test('no link inside the plan block leaves the skill folder', () => {
    for (const path of withPlanBlock) {
      const dir = join(ROOT, 'skills', path);
      for (const file of docsOf(dir)) {
        const body = readFileSync(file, 'utf8');
        const from = body.indexOf('<skills-plan>');
        if (from === -1) continue;
        const block = body.slice(from, body.indexOf('</skills-plan>'));
        for (const target of relativeLinks(file).filter((t) =>
          block.includes(`(${t}`)
        )) {
          assert.ok(
            !target.startsWith('..'),
            `${path}: plan block links out of the skill via "${target}"`
          );
        }
      }
    }
  });
});

describe('the report a run ends with has to lead with its result', () => {
  test('the tags on disk are exactly the roster', () => {
    assert.deepEqual(withTldrBlock.sort(), [...TLDR_CARRIERS].sort());
  });

  test('every reporting skill also carries the plan block', () => {
    // The two rules govern the same message from opposite ends — what may be hidden in it,
    // and what it opens with — so a skill bound by one and not the other has a report whose
    // lead is specified and whose body may still arrive folded.
    const missing = withTldrBlock.filter((p) => !withPlanBlock.includes(p));
    assert.deepEqual(
      missing,
      [],
      'a skill whose report leads with a TL;DR must also render the rest of it'
    );
  });

  test('no link inside the tldr block leaves the skill folder', () => {
    for (const path of withTldrBlock) {
      const dir = join(ROOT, 'skills', path);
      for (const file of docsOf(dir)) {
        const body = readFileSync(file, 'utf8');
        const from = body.indexOf('<skills-tldr>');
        if (from === -1) continue;
        const block = body.slice(from, body.indexOf('</skills-tldr>'));
        for (const target of relativeLinks(file).filter((t) =>
          block.includes(`(${t}`)
        )) {
          assert.ok(
            !target.startsWith('..'),
            `${path}: tldr block links out of the skill via "${target}"`
          );
        }
      }
    }
  });
});

describe('a unit result is one shape, not one per unit', () => {
  test('the tags on disk are exactly the roster', () => {
    assert.deepEqual(withResultBlock.sort(), [...RESULT_CARRIERS].sort());
    assert.deepEqual(withReviewResult, ['work/review-issue']);
  });

  test('every unit that reports a result also carries the decision records its questions use', () => {
    const missing = withResultBlock.filter(
      (p) => !withDecisionBlock.includes(p)
    );
    assert.deepEqual(missing, []);
  });
});

test('the requested outcome block ships with exactly the skills that own or hand off an outcome', () => {
  assert.deepEqual(skillsWithTag('<skills-outcome>').sort(), [
    'meta/update-tituskirch-skills',
    'repo/address-review',
    'repo/atomic-commit',
    'repo/maintain-repo',
    'repo/merge-deps',
    'repo/pull-request',
    'repo/release',
    'repo/sync-manifest-links',
    'repo/update-deps',
    'work/captain',
    'work/deliver-issue',
    'work/deliver-issue-queue',
    'work/handoff',
    'work/implement-issue',
    'work/review-issue',
    'work/supervise-repo',
    'work/supervise-workspace'
  ]);
});

describe('a decision record is one shape, not one per skill', () => {
  test('the tags on disk are exactly the roster', () => {
    assert.deepEqual(withDecisionBlock.sort(), [...DECISION_CARRIERS].sort());
  });

  test('no link inside the decision block leaves the skill folder', () => {
    for (const path of withDecisionBlock) {
      const dir = join(ROOT, 'skills', path);
      for (const file of docsOf(dir)) {
        const body = readFileSync(file, 'utf8');
        const from = body.indexOf('<skills-decision>');
        if (from === -1) continue;
        const block = body.slice(from, body.indexOf('</skills-decision>'));
        for (const target of relativeLinks(file).filter((t) =>
          block.includes(`(${t}`)
        )) {
          assert.ok(
            !target.startsWith('..'),
            `${path}: decision block links out of the skill via "${target}"`
          );
        }
      }
    }
  });
});
