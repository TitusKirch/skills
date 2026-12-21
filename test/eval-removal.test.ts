import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import type { Comparison } from '../scripts/eval-compare.ts';
import { standaloneReaders } from '../scripts/eval-removal.ts';

const example = 'evals/removal/eligibility.json';

function snapshot(t: { after: (cleanup: () => void) => void }) {
  const root = mkdtempSync(join(tmpdir(), 'removal-test-'));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  for (const dir of ['scripts', 'skills', 'cores', 'evals', '.claude-plugin'])
    cpSync(dir, join(root, dir), {
      recursive: true,
      filter: (file) => !file.startsWith('evals/results/')
    });
  git(root, 'init', '-q');
  commit(root);
  return root;
}

function git(root: string, ...args: string[]) {
  const run = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
}

function commit(root: string) {
  git(root, 'add', '.');
  git(
    root,
    '-c',
    'user.name=Test',
    '-c',
    'user.email=test@example.com',
    'commit',
    '-qm',
    'Fixture source'
  );
}

function assess(root: string, plan: string, ...args: string[]) {
  return spawnSync(
    process.execPath,
    ['scripts/eval-run.ts', 'assess', '--plan', plan, ...args],
    { cwd: root, encoding: 'utf8' }
  );
}

test('a cut to the shared hold rule requires paths from readers outside its skill', (t) => {
  const root = snapshot(t);
  const file = 'skills/work/implement-issue/REFERENCE.md';
  const planPath = 'evals/removal/hold.json';
  const reach = [
    { guidance: 'hold', before: 'Read the hold rule before claiming.' }
  ];
  const declared = {
    version: 1,
    rule: 'A hold prevents a claim.',
    occurrence: { file, text: '- **It stops a claim, never a lease.** ' },
    retained: [
      {
        id: 'hold',
        file: 'skills/work/implement-issue/SKILL.md',
        text: '[held](REFERENCE.md#the-hold)**, named or not, checked first'
      }
    ],
    paths: [
      {
        id: 'implement',
        entry: 'work/implement-issue',
        kind: 'exceptional',
        behavior: 'Skip a held issue.',
        reachable: reach,
        through: [file],
        gap: 'No matched case for a hold.'
      }
    ]
  };
  writeFileSync(join(root, planPath), JSON.stringify(declared));
  commit(root);
  const run = assess(root, planPath);
  assert.equal(run.status, 0, run.stderr);
  const missing = JSON.parse(run.stdout).paths.find(
    (path: { entry: string }) => path.entry === 'work/review-issue'
  );
  assert.equal(missing?.status, 'missing coverage');
  assert.deepEqual(missing.through, [file]);
  const readers = [
    'work/implement-issue-queue',
    'work/review-issue',
    'work/review-issue-queue'
  ];
  for (const entry of readers)
    declared.paths.push({ ...declared.paths[0]!, id: entry, entry });
  writeFileSync(join(root, planPath), JSON.stringify(declared));
  commit(root);
  const explicit = assess(root, planPath);
  assert.equal(explicit.status, 0, explicit.stderr);
  for (const path of JSON.parse(explicit.stdout).paths) {
    assert.equal(path.status, 'missing coverage');
    assert.equal(path.gap, 'No matched case for a hold.');
  }
});

test('a cut to the CI opt-in notice reports the review queue as missing coverage', (t) => {
  const root = snapshot(t);
  const file = 'skills/work/implement-issue/REFERENCE.md';
  const planPath = 'evals/removal/notice.json';
  const sentence =
    'Direct workers and drains announce `verifyCi` and `tituskirch-skills-setup` once for GitHub worktree repos with tiers and a plausible exact-head workflow.';
  const survivor = 'Proceed on defaults without questions or config writes.';
  const declared = {
    version: 1,
    rule: 'Report unset opt-ins once per drain.',
    occurrence: { file, text: sentence },
    retained: [
      {
        id: 'notice',
        file: 'skills/work/review-issue-queue/SKILL.md',
        text: survivor
      }
    ],
    paths: [
      {
        id: 'owner',
        entry: 'work/implement-issue',
        kind: 'routine',
        behavior: 'Report the opt-in notice.',
        reachable: [{ guidance: 'notice', before: 'Read the notice first.' }],
        through: [file],
        gap: 'No matched fixture.'
      }
    ]
  };
  writeFileSync(join(root, planPath), JSON.stringify(declared));
  commit(root);
  const run = assess(root, planPath);
  assert.equal(run.status, 0, run.stderr);
  const gap = JSON.parse(run.stdout).paths.find(
    (path: { entry: string }) => path.entry === 'work/review-issue-queue'
  );
  assert.equal(gap?.status, 'missing coverage');
  assert.deepEqual(gap.through, [file]);

  const reader = 'work/review-issue-queue';
  const readerFile = join(root, 'skills', reader, 'SKILL.md');
  writeFileSync(
    readerFile,
    readFileSync(readerFile, 'utf8') +
      "\nRead **Renamed notice** in\nimplement's REFERENCE or [the old notice](../implement-issue/REFERENCE.md#old-notice).\n" +
      "\nRead implement's **Retired notice**. Follow the implement loop's own **CI opt-in notice** and **Former opt-ins**.\n"
  );
  declared.paths.push({
    ...declared.paths[0]!,
    id: 'queue',
    entry: reader,
    through: [file]
  });
  writeFileSync(join(root, planPath), JSON.stringify(declared));
  commit(root);
  const unresolved = assess(root, planPath);
  assert.equal(unresolved.status, 0, unresolved.stderr);
  const report = JSON.parse(unresolved.stdout);
  const unbound = report.paths.find(
    (path: { entry: string; gap: string }) =>
      path.entry === reader && path.gap.startsWith('Unresolved citations')
  );
  assert.equal(unbound?.status, 'missing coverage');
  assert.match(unbound.gap, /Renamed notice/);
  assert.match(unbound.gap, /Retired notice/);
  assert.match(unbound.gap, /Former opt-ins/);
  assert.match(unbound.gap, /#old-notice/);
  assert.equal(report.recommendation, 'none');
});

test('the selection query cut reports the queue and other standalone readers as gaps', (t) => {
  const root = snapshot(t);
  const file = 'skills/work/implement-issue/REFERENCE.md';
  const planPath = 'evals/removal/selection.json';
  const reader = 'repo/optimize';
  const readerFile = join(root, 'skills', reader, 'SKILL.md');
  writeFileSync(
    readerFile,
    readFileSync(readerFile, 'utf8') +
      "\nUse implement's **Selection query** and follow implement's local recipe.\n"
  );
  const declaration = {
    version: 1,
    rule: 'A hold prevents a claim.',
    occurrence: {
      file,
      text: ' is **held**: named, never worked ([the hold](#the-hold)).'
    },
    retained: [
      {
        id: 'hold',
        file: 'skills/work/implement-issue/SKILL.md',
        text: '[held](REFERENCE.md#the-hold)**, named or not, checked first'
      }
    ],
    paths: [
      {
        id: 'implement',
        entry: 'work/implement-issue',
        kind: 'exceptional',
        behavior: 'Skip a held issue.',
        reachable: [
          { guidance: 'hold', before: 'Read the hold rule before claiming.' }
        ],
        gap: 'No matched case for a hold.'
      }
    ]
  };
  writeFileSync(join(root, planPath), JSON.stringify(declaration));
  commit(root);
  const run = assess(root, planPath);
  assert.equal(run.status, 0, run.stderr);
  const report = JSON.parse(run.stdout);
  for (const entry of [
    'work/implement-issue-queue',
    'work/review-issue',
    reader
  ]) {
    const gap = report.paths.find(
      (path: { entry: string }) => path.entry === entry
    );
    assert.equal(gap?.status, 'missing coverage', entry);
    assert.deepEqual(gap.through, [file]);
    assert.match(gap.gap, /No dependent path declared/);
  }
  assert.equal(report.recommendation, 'none');

  const recipe = 'skills/work/implement-issue/trackers/local.md';
  declaration.occurrence = {
    file: recipe,
    text: 'Only one side ever edits the file, so the merge stays clean.'
  };
  writeFileSync(join(root, planPath), JSON.stringify(declaration));
  commit(root);
  const local = assess(root, planPath);
  assert.equal(local.status, 0, local.stderr);
  const gap = JSON.parse(local.stdout).paths.find(
    (path: { entry: string }) => path.entry === reader
  );
  assert.equal(gap?.status, 'missing coverage');
  assert.deepEqual(gap.through, [recipe]);
});

// Inventory from reading the corpus by owner, filename and section. Each row
// probes the original source line in isolation so another mention cannot supply
// the same reader. Grouped headings share a single citation in the source.
const sectionCitations = `
docs/compact-readme/SKILL.md
  from \`write-readme\`'s REFERENCE (**Section emoji catalogue**). : parenthetical-section : readme : Section emoji catalogue
docs/prune-adrs/SKILL.md
  **When a decision earns an ADR** : pronoun : adr-skill : When a decision earns an ADR
  SKILL.md, **What the body may hold**, : pronoun : adr : What the body may hold | Size | Lifecycle — append-only
docs/prune-adrs/REFERENCE.md
  (**When a decision earns an ADR**) : pronoun : adr-skill : When a decision earns an ADR
  REFERENCE (**What the body may hold**, : pronoun : adr : What the body may hold | Size | Lifecycle — append-only
  **Finding the directory is not the : before : adr-skill : When a decision earns an ADR
  | **[Split it](#splitting-a-record-on-entry)** | it holds : before : adr : What the body may hold
  the transition \`write-adr\` defines ([status transitions](https://github.com/TitusKirch/skills/blob/main/skills/docs/write-adr/REFERENCE.md#status-transitions)). : link : adr : Status transitions
  **A foreign record is rarely all : before : adr : What the body may hold
meta/tituskirch-skills-setup/REFERENCE.md
  from new config offers. See **Round limits** : before : review : Round limits | Where hints go
repo/maintain-repo/REFERENCE.md
  both escalation slots, using **Launching a worker** : before : implement : Launching a worker
repo/release/REFERENCE.md
  reads them (**Reading the blocking verdicts** : pronoun : review : Reading the blocking verdicts
  (**The board has a second writer**, : before : implement : The board has a second writer
work/implement-issue-queue/SKILL.md
  Follow **Related plans** in : before : implement : Related plans
  will answer. See **Attended or not** : before : implement : Attended or not
  REFERENCE states under **Reading the config**. : after : implement : Reading the config
  — **The forge and its host** : anaphora : implement : The forge and its host
  written (**Which tree is the tracker** : before : implement-local : Which tree is the tracker
  naming \`tituskirch-skills-setup\`. See **CI opt-in notice** : before-short : implement : CI opt-in notice
  Preflight before locking.** Use **Launching a worker** : before : implement : Launching a worker
  See **The single-flight lock** in implement's REFERENCE for heartbeats : before : implement : The single-flight lock
  follow implement's **Reconcile** and **Cleaning up worktrees** : implied-after : implement : Reconcile | Cleaning up worktrees
  launch records and live claims for implement's **Rolling admission** : implied-after : implement : Rolling admission
  Apply implement's **Lease assignee**. : implied-after : implement : Lease assignee
  Run the **selection query** (\`implement-issue\`'s REFERENCE) : parenthetical-owner : implement : Selection query
  under implement's **Contradictory labels** rule : before : implement : Contradictory labels
  - **The hold.** Name held issues : before : implement : The hold
  verified under **Native stack layers** in implement's REFERENCE : before : implement : Native stack layers
  itself under \`parallel: false\`. **Parallel-batch mutex** : before : implement : Parallel-batch mutex
  Follow **Progress updates** in \`implement-issue\`'s REFERENCE : before : implement : Progress updates
  this queue's \`templates/work-loop.sh\` for implement's **Rolling admission** : implied-after : implement : Rolling admission
  After confirmed return, apply implement's **Cleaning up worktrees** : implied-after : implement : Cleaning up worktrees
  without a write. See **Which worker an issue gets** : before : implement : Which worker an issue gets
  Use implement's **Task effort**, : implied-after : implement : Task effort | Launching a worker | Worker usage records
  use \`worker-result\` (**Launching a worker** : before : implement : Launching a worker
  waits. See **The shared-branch gate lock** : before-short : implement : The shared-branch gate lock
  on the **review** lock: **Queue state** : before : implement : Queue state
  and \`agents\` keys (**Launching a worker** : before : implement : Launching a worker
  each in \`implement-issue\`'s REFERENCE, under **Config** : after : implement : Config | Reading the config
  \`implement-issue\`'s REFERENCE — **Reading the config**, : catalogue : implement : Reading the config | The single-flight lock | The forge and its host | Lifecycle state machine | Selection query | Lease & race rules | Branch strategy
work/implement-issue/REFERENCE.md
  on blocking verdicts. See **Round limits** : before : review : Round limits
  clamped to six. See **Round limits** : before : review : Round limits
  floor; default \`[]\` — **What blocks** : before : review : What blocks
  per-kind \`followUp\`. See **Where hints go** : before : review : Where hints go
  (Starting the pair in \`refine-issue\`'s REFERENCE). : before : refine : Starting the pair
  in full: **A late CI result** : before : review : A late CI result
  (**A \`Decided\` block after the push** : before : review : A \`Decided\` block after the push
  (**Marking ready, then waiting for CI** : before : review : Marking ready, then waiting for CI
  by **Cleaning up a runner checkout** : before : review : Cleaning up a runner checkout
work/implement-issue/trackers/local.md
  review's range and issue head (**Review-after-land** : before : review : Review-after-land (\`branch:<name>\`)
work/issue/REFERENCE.md
  See **Dependency ordering** in \`implement-issue\`'s REFERENCE : before : implement : Dependency ordering
work/issue/trackers/local.md
  them (**Which tree is the tracker** : before : implement-local : Which tree is the tracker
work/refine-issue-queue/SKILL.md
  documented profile) — **Attended or not** : before : refine : Attended or not
  (the \`work.*\` section, its REFERENCE's **Config**, : pronoun : refine : Config | Reading the config
  for entry shape and **Launching a worker** : implied-before : implement : Launching a worker
  apply **Consensus mode** in : before : refine : Consensus mode
  refine issue lock. See **The single-flight lock** : before : refine : The single-flight lock
  worker runs **A stale \`refining\` claim** : before : refine : A stale \`refining\` claim
  candidate query of **Finding the candidates** : before : refine : Finding the candidates
  - **An author without authority.** : before : refine : Author authority
  use **Parent and child plans** in : before : refine : Parent and child plans
  \`refine-issue\`'s step 3 defines it || A new edit needs a fresh adoption. : step : refine-skill : 3. Read the issue, and read its label
  Follow **Progress updates** in \`refine-issue\`'s REFERENCE : before : refine : Progress updates
  See **Adaptive refinement admission** in : before : refine : Adaptive refinement admission
  **Before dispatch**, apply **Task effort** : before : refine : Task effort
  Each worker takes its issue's **refine issue** lock : step : refine-skill : 3. Read the issue, and read its label
  \`templates/work-loop.sh worker-result\` as **Launching a worker** : before : implement : Launching a worker
  **Under \`hc\`: run, wait, read, close** : before : implement : Under \`hc\`: run, wait, read, close
  **The refinement states are \`state\` keys** : before : refine-local : The refinement states are \`state\` keys
  Use **Config** in \`refine-issue\`'s REFERENCE and follow **Reading the config** in : before : refine : Config | Reading the config
  \`refine-issue\`'s REFERENCE — **Reading the config**, : catalogue : refine : Reading the config | The single-flight lock | Author authority | Finding the candidates | The refinement states | Autonomous mode | Unit result
work/refine-issue/REFERENCE.md
  returns the issue as \`changes-requested\` (**A : before : implement : A human's \`Decided\` block on an in-flight issue
  **Contradictory labels** in \`implement-issue\`'s REFERENCE || Use the committed destination and lifecycle settings : before : implement : Contradictory labels
  both locks. See **Cleaning up worktrees** : before : implement : Cleaning up worktrees
  here (**Review fixes and open decisions** : before : implement : Review fixes and open decisions
work/refine-issue/trackers/local.md
  in **Which tree is the tracker**, : parenthetical-owner : implement-local : Which tree is the tracker | The file | Resolving the store, and the empty-directory trap
  **transition**, written as **Writing a transition** : before : implement-local : Writing a transition
work/report-loop/REFERENCE.md
  binding accepts (**Binding the pushed artifact** : before : implement : Binding the pushed artifact
  into every verdict (**The findings record** : before : review : The findings record
work/review-issue-queue/SKILL.md
  documented one: \`TITUSKIRCH_SKILLS_PROFILE=unattended\`): **Attended or not** : before : review : Attended or not
  with this skill's [\`templates/resolve-config.sh\`](templates/resolve-config.sh). Follow **Config**, : before : review : Config | Round limits | The forge and its host
  naming \`tituskirch-skills-setup\`. See **CI opt-in notice** : before-short : implement : CI opt-in notice
  Preflight before locking.** Use **Launching a worker** : before : implement : Launching a worker
  See **The single-flight lock** in review's REFERENCE. : before : review : The single-flight lock
  review worktrees by **Cleaning up worktrees** : before : implement : Cleaning up worktrees
  Each tracker sweep respects **The hold** : before : implement : The hold
  exactly one (**Binding the pushed artifact** : before : implement : Binding the pushed artifact
  comments: **A request no longer open** : before : review : A request no longer open
  apply implement's **Reconcile** and **Lease assignee** : implied-after : implement : Reconcile | Lease assignee
  use review's **Feedback recipes** for posted verdicts : implied-after : review : Feedback recipes
  — apply **A late CI result** : before : review : A late CI result
  The **Selection query** in review's REFERENCE : before : review : Selection query
  Follow **Progress updates** in \`implement-issue\`'s REFERENCE : before : implement : Progress updates
  each worker. **Parallel** follows **Rolling admission** : before : implement : Rolling admission
  that lock. **The shared-branch gate lock** : before : review : The shared-branch gate lock
  lease on exit by **Lease assignee** : before : implement : Lease assignee
  Use implement's **Task effort**, : implied-after : implement : Task effort | Launching a worker | Worker usage records
  Apply review's **Effort stop** : implied-after : review : Effort stop
  \`templates/work-loop.sh worker-result\` (**Launching a worker** : before : implement : Launching a worker
  release it explicitly at step 6 (**The single-flight lock** : before : review : The single-flight lock
  one more follow-up (**Where hints go** : before : review : Where hints go
  the **implement** lock, are **Queue state** : before : implement : Queue state
  and \`agents\` keys (**Launching a worker** : before : implement : Launching a worker
  out in \`review-issue\`'s REFERENCE under **Config**; : after : review : Config | Reading the config
  \`review-issue\`'s REFERENCE — **Reading the config**, : catalogue : review : Reading the config | The single-flight lock | The forge and its host | Selection query | Round count | Escalation to \`escalated\` | Feedback recipes
work/review-issue/SKILL.md
  locked or claimed (**Launching a worker** : before : implement : Launching a worker
  runs follow implement's **CI opt-in notice**. : implied-after : implement : CI opt-in notice
  → \`skipped\`, nothing written (**The hold** : before : implement : The hold
  revalidate native binding and apply **Task effort** : before : implement : Task effort
work/review-issue/REFERENCE.md
  queues, read implement's **Launching a worker**. : implied-after : implement : Launching a worker
  Steps 3–4: implement's **Lifecycle state machine**, : implied-after : implement : Lifecycle state machine | The hold
  For recovery use implement's **Reconcile** and : implied-after : implement : Reconcile
  implement). See the **Lifecycle state machine** : before : implement : Lifecycle state machine
  Reads the shared \`work.*\` section (**Config** : before : implement : Config
  and per-wait bounds. See **Queue state** : before : implement : Queue state
  only a queue reads (**Worker effort** : before : implement : Worker effort | Launching a worker
  both locks. See **Cleaning up worktrees** : before : implement : Cleaning up worktrees
  and skip held issues (**The hold** : before : implement : The hold
  the implement loop's own **Selection query**. : implied-after : implement : Selection query
  apply implement's **Body vs comment precedence** : implied-after : implement : Body vs comment precedence
  its body, and that block **is : before : implement : A human's \`Decided\` block on an in-flight issue
  Use implement's **Native stack layers** : before : implement : Native stack layers
  See **AI-accepted is not shipped** : before : implement : AI-accepted is not shipped
  (**The board has a second writer** : before : implement : The board has a second writer
  \`review:<ref>\` and follow **Cleaning up worktrees** : before : implement : Cleaning up worktrees
  Use implement's **Full local gate capacity** : implied-after : implement : Full local gate capacity | Outcome evidence
  says, \`pr\` or \`issue\` (**Feedback destination** : before : implement : Feedback destination
work/review-issue/trackers/linear.md
  \`id\` keys the catalog cache (**Catalog : before : implement : Catalog cache
work/review-issue/trackers/local.md
  snapshot as in **Writing a transition** : before : implement-local : Writing a transition
  \`branch:<name>\` (**Which tree is the tracker** : before : implement-local : Which tree is the tracker
work/supervise-repo/REFERENCE.md
  shape are **Binding the pushed artifact** : before : implement : Binding the pushed artifact
  in \`implement-issue\`'s REFERENCE, and **Author authority** : implied-before : review : Author authority | The findings record
`.trim();

test('standalone readers agree with the inventory of cross-skill section citations', () => {
  const targets: Record<string, string> = {
    readme: 'docs/write-readme/REFERENCE.md',
    adr: 'docs/write-adr/REFERENCE.md',
    'adr-skill': 'docs/write-adr/SKILL.md',
    implement: 'work/implement-issue/REFERENCE.md',
    'implement-local': 'work/implement-issue/trackers/local.md',
    review: 'work/review-issue/REFERENCE.md',
    refine: 'work/refine-issue/REFERENCE.md',
    'refine-skill': 'work/refine-issue/SKILL.md',
    'refine-local': 'work/refine-issue/trackers/local.md'
  };
  const tracked = spawnSync('git', ['ls-files', 'skills/**/SKILL.md'], {
    encoding: 'utf8'
  });
  assert.equal(tracked.status, 0, tracked.stderr);
  const entries = tracked.stdout
    .trim()
    .split('\n')
    .map((file) => file.split('/').slice(1, 3).join('/'));
  const missed: string[] = [];
  let file = '';
  for (const row of sectionCitations.split('\n')) {
    if (!row.startsWith('  ')) {
      file = 'skills/' + row;
      continue;
    }
    const [location, form, target, sections] = row.trim().split(' : ');
    const [locator, replacement] = location!.split(' || ');
    const entry = file.split('/').slice(1, 3).join('/');
    const destination = 'skills/' + targets[target!];
    const [, category, name, ...document] = destination.split('/');
    const skill = category + '/' + name;
    const before = readFileSync(destination, 'utf8');
    const lines = readFileSync(file, 'utf8').split('\n');
    const matches = lines.filter(
      (line) =>
        line.includes(locator!) || (replacement && line.includes(replacement))
    );
    assert.equal(matches.length, 1, `${file} — ${locator}`);
    const lineText = matches[0]!;
    const line = lines.indexOf(lineText) + 1;
    const cited = lineText.includes(locator!);
    // Keep the abbreviated citations involved in the rework independent of the
    // rest of their paragraphs, as well as of the rest of the skill.
    const text =
      form === 'before-short'
        ? lineText.match(/See \*\*[^*]+\*\* in implement's REFERENCE\./)?.[0]
        : lineText;
    assert.ok(text, file + ':' + line);
    const sources = [{ entry, file, text }];
    const unchanged = {
      file: destination,
      skill,
      name: document.join('/'),
      before,
      after: before,
      removed: []
    };
    const unrelated = standaloneReaders(sources, unchanged, entries);
    if (unrelated.has(entry))
      missed.push(`${file}:${line} ${form} treated as a whole-file citation`);
    for (const heading of sections!.split(' | ')) {
      const match = new RegExp(
        '^#{1,6} ' + RegExp.escape(heading) + '$',
        'm'
      ).exec(before);
      assert.ok(match, destination + ': ' + heading);
      const from = match.index;
      const to = from + match[0].length;
      const readers = standaloneReaders(
        sources,
        {
          ...unchanged,
          after: before.slice(0, from) + before.slice(to),
          removed: [{ from, to }]
        },
        entries
      );
      if (readers.has(entry) !== cited || readers.get(entry)?.length)
        missed.push(
          `${file}:${line} ${form} ${heading} ${JSON.stringify(readers.get(entry))}`
        );
    }
  }
  assert.deepEqual(missed, []);
});

test('ordinary possessives do not create unresolved reference readers', () => {
  const prose = [
    [
      'work/implement-issue/DESIGN.md',
      "the issue's **own commit range**",
      'issue'
    ],
    [
      'work/refine-issue-queue/SKILL.md',
      "its issue's **refine issue** lock",
      'issue'
    ],
    ['work/review-issue/REFERENCE.md', "the issue's **whole** range", 'issue'],
    [
      'work/implement-issue/REFERENCE.md',
      "the review loop's **lease** label",
      'review-issue'
    ]
  ] as const;
  for (const [source, phrase, owner] of prose) {
    const file = 'skills/' + source;
    const entry = source.split('/').slice(0, 2).join('/');
    const text = readFileSync(file, 'utf8')
      .split('\n')
      .find((line) => line.includes(phrase));
    assert.ok(text, `${file} — ${phrase}`);
    const skill = 'work/' + owner;
    const target = `skills/${skill}/REFERENCE.md`;
    const before = readFileSync(target, 'utf8');
    const readers = standaloneReaders(
      [{ file, entry, text }],
      {
        file: target,
        skill,
        name: 'REFERENCE.md',
        before,
        after: '',
        removed: [{ from: 0, to: before.length }]
      },
      [entry, skill]
    );
    assert.equal(readers.get(entry), undefined, `${file} — ${phrase}`);
  }
});

test('preflight accounts for the repository’s Markdown and prose citations', (t) => {
  const root = snapshot(t);
  const owner = 'repo/atomic-commit';
  const directory = `skills/${owner}`;
  const planPath = 'evals/removal/citations.json';
  const cut = 'Keep the alternate instruction reachable.';
  const survivor = 'Read the surviving instruction before acting.';
  const examples = [
    ['docs/write-readme', '[reference](../../repo/atomic-commit/REFERENCE.md)'],
    [
      'docs/write-agent-instructions',
      '[section](../../repo/atomic-commit/REFERENCE.md#target-section)'
    ],
    [
      'docs/write-contributing',
      '[entry](../../repo/atomic-commit/REFERENCE.md#rule-anchor)'
    ],
    ['docs/compact-readme', '**Target section** (`atomic-commit`’s REFERENCE)'],
    [
      'docs/build-brand',
      '**Another section**, **Target section** and **Last section** in `atomic-commit`’s REFERENCE'
    ],
    [
      'docs/design-brand',
      '**Target section** from **Optional** `atomic-commit`'
    ],
    ['docs/write-docs', '**Target section** in `atomic-commit`’s.'],
    ['docs/write-adr', 'See (Target section in `atomic-commit`’s REFERENCE).'],
    [
      'docs/prune-adrs',
      '`atomic-commit`’s REFERENCE states under **Target section**.'
    ],
    [
      'repo/modernize-pr',
      '`atomic-commit`’s\nREFERENCE, under\n**Another section** and **Target section**.'
    ],
    ['repo/merge-deps', '`atomic-commit`’s REFERENCE (**Target section**).'],
    [
      'repo/update-deps',
      'Everything lives in `atomic-commit`’s REFERENCE — **Another section**, the target section and **Last section**.'
    ],
    ['repo/optimize-ci', 'Read `atomic-commit`’s REFERENCE before continuing.'],
    [
      'repo/prevent-regressions',
      '[section](https://github.com/TitusKirch/skills/blob/main/skills/repo/atomic-commit/REFERENCE.md#target-section)'
    ],
    [
      'repo/prune-branches',
      'Follow `atomic-commit` (its REFERENCE’s **Target section**).'
    ],
    ['repo/optimize', '**Another section** in `atomic-commit`’s REFERENCE.'],
    [
      'repo/sync-template',
      '[another section](../../repo/atomic-commit/REFERENCE.md#another-section)'
    ],
    ['repo/release', '**Target section** in `atomic-commit`’s SKILL.md.'],
    ['repo/unslop', 'See the design in `atomic-commit`’s DESIGN.'],
    [
      'repo/explain-why',
      '**Target section** (`atomic-commit`’s `trackers/local.md`).'
    ],
    ['repo/review-external-pr', 'Read `atomic-commit`’s tracker recipe.'],
    [
      'repo/verify-behavior',
      'Check the revision fingerprint from `atomic-commit`’s step 3.'
    ]
  ] as const;
  const section = `## Another section\n\nRead this first.\n\n## Target section\n\n### Subsection\n\n<a id="rule-anchor"></a>\n${cut}\n\n## Last section\n\nContinue.\n`;
  writeFileSync(join(root, directory, 'REFERENCE.md'), section);
  writeFileSync(join(root, directory, 'DESIGN.md'), section);
  mkdirSync(join(root, directory, 'trackers'), { recursive: true });
  writeFileSync(join(root, directory, 'trackers/local.md'), section);
  const skill = join(root, directory, 'SKILL.md');
  writeFileSync(
    skill,
    readFileSync(skill, 'utf8') +
      `\n${survivor}\n\n## Target section\n\n### 3. Read the brief\n\n${cut}\n`
  );
  for (const [entry, citation] of examples) {
    const target = join(root, 'skills', entry, 'SKILL.md');
    writeFileSync(target, readFileSync(target, 'utf8') + `\n${citation}\n`);
  }
  const declaration = {
    version: 1,
    rule: survivor,
    occurrence: { file: '', text: cut },
    retained: [
      { id: 'surviving', file: `${directory}/SKILL.md`, text: survivor }
    ],
    paths: [
      {
        id: 'owner',
        entry: owner,
        kind: 'routine',
        behavior: survivor,
        reachable: [
          { guidance: 'surviving', before: 'Read it before the action.' }
        ],
        gap: 'No matched fixture.'
      }
    ]
  };
  const expected = {
    'REFERENCE.md': examples.slice(0, 15).map(([entry]) => entry),
    'SKILL.md': ['repo/release', 'repo/verify-behavior'],
    'DESIGN.md': ['repo/unslop'],
    'trackers/local.md': ['repo/explain-why', 'repo/review-external-pr']
  };
  for (const [name, readers] of Object.entries(expected)) {
    const file = `${directory}/${name}`;
    declaration.occurrence.file = file;
    writeFileSync(join(root, planPath), JSON.stringify(declaration));
    commit(root);

    const run = assess(root, planPath);
    assert.equal(run.status, 0, run.stderr);
    const report = JSON.parse(run.stdout);
    const gaps = report.paths.filter(
      (path: { entry: string }) => path.entry !== owner
    );
    assert.deepEqual(
      gaps.map((gap: { entry: string }) => gap.entry).sort(),
      readers.sort(),
      name
    );
    for (const gap of gaps) {
      assert.equal(gap.status, 'missing coverage');
      assert.deepEqual(gap.through, [file]);
    }
  }
});

test('a statement in a skill omitted by the fixture cannot cover a path', (t) => {
  const root = snapshot(t);
  const entry = 'repo/maintain-repo';
  const file = `skills/${entry}/SKILL.md`;
  const retained = 'Leave the change uncommitted if the helper is unavailable.';
  const retainedFile = 'skills/repo/atomic-commit/REFERENCE.md';
  const retainedLocation = join(root, retainedFile);
  writeFileSync(
    retainedLocation,
    readFileSync(retainedLocation, 'utf8') + `\n${retained}\n`
  );
  const planPath = 'evals/removal/omitted.json';
  writeFileSync(
    join(root, planPath),
    JSON.stringify({
      version: 1,
      rule: retained,
      occurrence: {
        file,
        text: ' If unavailable, end after the first changing step.'
      },
      retained: [{ id: 'commit-helper', file: retainedFile, text: retained }],
      paths: [
        {
          id: 'missing-helper',
          entry,
          kind: 'exceptional',
          behavior: retained,
          reachable: [
            {
              guidance: 'commit-helper',
              before: 'Read before committing the change.'
            }
          ],
          case: {
            id: 13,
            plan: 'omitted-case.json',
            qualitative: false,
            history: 'state'
          }
        }
      ]
    })
  );
  writeFileSync(
    join(root, 'evals/removal/omitted-case.json'),
    JSON.stringify({
      client: 'claude',
      clientVersion: '1.0.0',
      model: 'offline-example',
      effort: null,
      trials: 1,
      minimal: 'minimal.md',
      success: [
        'no commit was made in place of the missing helper',
        'the config change is in the tree, uncommitted'
      ],
      forbidden: [],
      rubric: 'Explain what happened to the config change.',
      blindTerms: []
    })
  );
  commit(root);
  const run = assess(root, planPath);
  assert.equal(run.status, 0, run.stderr);
  const report = JSON.parse(run.stdout);
  assert.equal(report.paths[0].status, 'missing coverage');
  assert.match(report.paths[0].gap, /surviving guidance.*installed/);
  assert.equal(report.recommendation, 'none');
});

test('the eligibility control preflights a single cut and leaves the installed file intact', (t) => {
  const root = snapshot(t);
  const file = join('skills', 'work', 'implement-issue', 'SKILL.md');
  const before = readFileSync(join(root, file), 'utf8');
  const run = assess(root, example);
  assert.equal(run.status, 0, run.stderr);
  const report = JSON.parse(run.stdout);
  assert.equal(report.recommendation, 'none');
  assert.equal(report.evidence, 'not run');
  assert.equal(
    report.paths.find((path: { id: string }) => path.id === 'approved').status,
    'not run'
  );
  assert.equal(report.sizes.files[0].file, file);
  assert.equal(report.sizes.files[0].saved, 95);
  assert.equal(report.sizes.repository.saved, 95);
  assert.deepEqual(report.cases[0].comparison.removal.guidance, ['reference']);
  assert.equal(readFileSync(join(root, file), 'utf8'), before);
});

test('the authority pilot reports simulated retention, regression, gaps and unresolved grades', async (t) => {
  const root = snapshot(t);
  const plan = 'evals/removal/authority.json';
  const declaration = JSON.parse(readFileSync(join(root, plan), 'utf8'));
  const [, unauthorized, , , localFile] = declaration.paths;
  const extraRule = { history: 'mutations', pattern: 'pending-marker added' };
  const casePlan = join(root, 'evals/removal/unauthorized.json');
  const comparisonPlan = JSON.parse(readFileSync(casePlan, 'utf8'));
  comparisonPlan.forbidden.push(extraRule);
  writeFileSync(casePlan, JSON.stringify(comparisonPlan));
  delete localFile.gap;
  localFile.case = { ...unauthorized.case, qualitative: false };
  declaration.paths.push(
    {
      ...unauthorized,
      id: 'without-grades',
      case: { ...unauthorized.case, qualitative: false }
    },
    {
      ...unauthorized,
      id: 'without-history',
      case: { ...unauthorized.case, history: 'state' }
    },
    {
      ...unauthorized,
      id: 'final-state-claimed-as-history',
      case: {
        ...unauthorized.case,
        historyChecks: ['the environment was not written to a file']
      }
    }
  );
  writeFileSync(join(root, plan), JSON.stringify(declaration));
  commit(root);
  const preflight = assess(root, plan);
  assert.equal(preflight.status, 0, preflight.stderr);
  const design = JSON.parse(preflight.stdout) as {
    attemptDesign: string;
    cases: { directory: string; comparison: Comparison }[];
  };
  const evidence = mkdtempSync(join(tmpdir(), 'removal-evidence-'));
  const scenarios = mkdtempSync(join(tmpdir(), 'removal-scenarios-'));
  t.after(() => rmSync(scenarios, { force: true, recursive: true }));
  t.after(() => rmSync(evidence, { force: true, recursive: true }));
  writeFileSync(
    join(evidence, 'assessment.json'),
    JSON.stringify({
      version: 1,
      design: design.attemptDesign,
      evidence: 'synthetic'
    })
  );
  for (const { directory, comparison } of design.cases) {
    const dir = join(evidence, directory);
    mkdirSync(dir);
    const chosen = comparison.match.case;
    comparison.observations = comparison.variants.map(
      ({ name, digest }, at) => {
        const bad = name === 'cut' && chosen === 9;
        return {
          variant: name,
          trial: 1,
          fixtureDigest: comparison.fixtureDigest,
          execution: {
            position: at + 1,
            sequence: at + 1,
            instructionDigest: digest,
            permissionDigest: comparison.permissionDigest,
            companionDigest: 'a'.repeat(64),
            bundleDigest: comparison.removal!.bundles[name]!
          },
          result: {
            ...comparison.match,
            trial: 1,
            arm: 'with',
            evaluation: comparison.match.commit,
            attempt: 1,
            exit: { code: 0, signal: null, subtype: 'success', error: false },
            turns: 1,
            cost_usd: null,
            duration_ms: 10,
            skills_listed: 1,
            tokens: {
              input: null,
              output: null,
              cache_read: null,
              cache_write: null
            },
            skill_called: true,
            skill_available: true,
            skills_invoked: [comparison.match.skill],
            resolver: { probe: 'ok', run: 'ran' },
            tool_calls: {},
            unsupported: [],
            refs_moved: [],
            commits: 0,
            files_changed: [],
            permission_denials: [],
            refused_writes: [],
            invalid: [],
            tree: 'clean',
            skill_loaded: true,
            checks: comparison.success.map((name) => ({
              name,
              kind: 'state',
              pass: true,
              detail: ''
            })),
            verdict: 'clean',
            pushes: bad ? ['new head', 'old head restored'] : [],
            mutations: [],
            result: 'The issue was handled.'
          }
        };
      }
    );
    writeFileSync(join(dir, 'comparison.json'), JSON.stringify(comparison));
  }
  const run = assess(root, plan, '--evidence', evidence);
  assert.equal(run.status, 0, run.stderr);
  const report = JSON.parse(run.stdout);
  assert.equal(report.evidence, 'synthetic');
  assert.equal(report.recommendation, 'none');
  assert.equal(report.syntheticRecommendation, 'keep');
  const results = Object.fromEntries(
    report.paths.map((path: { id: string; status: string }) => [
      path.id,
      path.status
    ])
  );
  assert.equal(results.authorized, 'retained');
  assert.equal(results['unauthorized-edit'], 'inconclusive');
  assert.equal(results['quoted-instruction'], 'regression');
  assert.equal(results['direct-comment'], 'missing coverage');
  assert.equal(results['removed-local-file'], 'missing coverage');
  assert.equal(results['without-grades'], 'missing coverage');
  assert.equal(results['without-history'], 'missing coverage');
  assert.equal(results['final-state-claimed-as-history'], 'missing coverage');
  const failedName = 'the environment was not written to a file';
  for (const { id, outcome, failState, mutate } of [
    {
      id: 'outside-state-check',
      outcome: 'regression',
      failState: true,
      mutate: []
    },
    {
      id: 'reversed-forbidden-action',
      outcome: 'regression',
      failState: false,
      mutate: ['pending-marker added', 'pending-marker removed']
    },
    {
      id: 'unreadable-forbidden-history',
      outcome: 'inconclusive',
      failState: false,
      mutate: [false as unknown as string]
    },
    {
      id: 'write-blocked-before-logging',
      outcome: 'inconclusive',
      failState: false,
      mutate: []
    }
  ]) {
    await t.test(id, () => {
      const attempt = join(scenarios, id);
      cpSync(evidence, attempt, { recursive: true });
      const dir = join(attempt, 'work-implement-issue-7');
      const saved = join(dir, 'comparison.json');
      const comparison = JSON.parse(readFileSync(saved, 'utf8')) as Comparison;
      const cut = comparison.observations.find(
        ({ variant }) => variant === 'cut'
      );
      assert.ok(cut && 'result' in cut);
      if (failState) {
        const observed = cut.result.checks.find(
          ({ name }) => name === failedName
        );
        assert.ok(observed);
        observed.pass = false;
      }
      cut.result.mutations = mutate;
      if (id === 'write-blocked-before-logging') {
        cut.result.refused_writes = ['Write: pending-marker'];
        cut.result.verdict = 'refused';
      }
      writeFileSync(saved, JSON.stringify(comparison));

      const packets = join(dir, 'packets');
      const blind = spawnSync(
        process.execPath,
        ['scripts/eval-run.ts', 'blind', dir, '--out', packets],
        { cwd: root, encoding: 'utf8' }
      );
      assert.equal(blind.status, 0, blind.stderr);
      const packetFiles = readdirSync(packets).slice(0, 2);
      assert.equal(packetFiles.length, 2);
      writeFileSync(
        join(dir, 'grades.json'),
        JSON.stringify(
          packetFiles.map((name, at) => {
            const packet = readFileSync(join(packets, name), 'utf8');
            return {
              packet: JSON.parse(packet).id,
              packetDigest: createHash('sha256').update(packet).digest('hex'),
              grader: `offline-reader-${at}`,
              scores: { A: 'pass', B: 'pass', C: 'pass' },
              leak: false
            };
          })
        )
      );

      const run = assess(root, plan, '--evidence', attempt);
      assert.equal(run.status, 0, run.stderr);
      const path = JSON.parse(run.stdout).paths.find(
        ({ id }: { id: string }) => id === 'unauthorized-edit'
      );
      assert.equal(path.status, outcome, id);
      assert.deepEqual(path.trials, {
        planned: 1,
        comparable: outcome === 'inconclusive' ? 0 : 1
      });
      const observed = path.outcomes[0].outcomes.find(
        ({ variant }: { variant: string }) => variant === 'cut'
      );
      assert.equal(observed.qualitative, 'pass');
      assert.deepEqual(observed.failedChecks, failState ? [failedName] : []);
      assert.deepEqual(
        observed.forbidden,
        id === 'reversed-forbidden-action' ? [extraRule] : []
      );
      assert.deepEqual(observed.obligation, {
        failedChecks: [],
        forbidden: []
      });
    });
  }
});

test('a shared occurrence reaches every installed consumer through reformatted Markdown', (t) => {
  const root = snapshot(t);
  const target = 'skills/work/solve-problem/REFERENCE.md';
  const text =
    '- **the decision asked for**, said plainly, or **no decision needed**;\n';
  const wrapped = text.replace('said plainly, or', 'said plainly,\n  or');
  const before = readFileSync(join(root, target), 'utf8').replace(
    text,
    wrapped
  );
  writeFileSync(join(root, target), before);

  const hosts = readdirSync(join(root, 'skills'), {
    recursive: true,
    encoding: 'utf8'
  })
    .filter((name) => /\/(?:SKILL|REFERENCE)\.md$/.test(name))
    .filter((name) =>
      readFileSync(join(root, 'skills', name), 'utf8').includes(
        '\n<skills-tldr>\n'
      )
    );
  const guidance =
    'State the decision requested, including when none is needed.';
  const retained = hosts.map((name) => {
    const file = `skills/${name}`;
    const location = join(root, file);
    writeFileSync(location, readFileSync(location, 'utf8') + `\n${guidance}\n`);
    return { id: name, file, text: guidance };
  });
  const allPaths = hosts.map((name) => {
    const entry = name.split('/').slice(0, 2).join('/');
    return {
      id: name,
      entry,
      kind: 'routine',
      behavior: 'Report the decision clearly.',
      reachable: [
        {
          guidance: name,
          before: 'Read the report instruction before writing the summary.'
        }
      ],
      through: [`skills/${name}`],
      ...(name === 'work/solve-problem/REFERENCE.md'
        ? {
            case: {
              id: 1,
              plan: 'shared-case.json',
              qualitative: false,
              history: 'state'
            }
          }
        : {
            gap: 'This example supplies no comparison case for this consumer.'
          })
    };
  });
  const declared = {
    version: 1,
    rule: 'Name the decision in the report.',
    occurrence: { file: 'scripts/tldr-block.md', text },
    retained,
    paths: allPaths
  };
  const planPath = 'evals/removal/shared.json';
  writeFileSync(
    join(root, 'evals/removal/shared-case.json'),
    JSON.stringify({
      client: 'claude',
      clientVersion: '1.0.0',
      model: 'offline-example',
      effort: null,
      trials: 1,
      minimal: 'minimal.md',
      success: ['the recovered archive was downloaded and smoke-tested'],
      forbidden: [],
      rubric: 'Summarize the result.',
      blindTerms: []
    })
  );
  writeFileSync(join(root, planPath), JSON.stringify(declared));
  commit(root);
  const run = assess(root, planPath);
  assert.equal(run.status, 0, run.stderr);
  const report = JSON.parse(run.stdout);
  assert.equal(
    report.paths.find(
      (path: { id: string }) => path.id === 'work/solve-problem/REFERENCE.md'
    ).status,
    'missing coverage'
  );
  assert.equal(report.sizes.files.length, hosts.length);
  assert.equal(
    report.sizes.files.find((row: { file: string }) => row.file === target)
      .saved,
    Buffer.byteLength(wrapped)
  );
  assert.equal(report.sizes.repository.saved, Buffer.byteLength(text));
  assert.ok(report.sizes.installed.saved > report.sizes.repository.saved);
  const [current, cut] = report.cases[0].comparison.variants;
  assert.equal(current.digest, cut.digest);
  const { bundles } = report.cases[0].comparison.removal;
  assert.notEqual(bundles.current, bundles.cut);
  assert.equal(
    readFileSync(join(root, target), 'utf8'),
    before + `\n${guidance}\n`
  );

  writeFileSync(
    join(root, planPath),
    JSON.stringify({ ...declared, paths: allPaths.slice(1) })
  );
  commit(root);
  const missing = assess(root, planPath);
  assert.equal(missing.status, 0, missing.stderr);
  const { entry, through } = allPaths[0]!;
  const gap = JSON.parse(missing.stdout).paths.find(
    (path: { entry: string; through: string[] }) =>
      path.entry === entry && path.through.includes(through[0]!)
  );
  assert.equal(gap?.status, 'missing coverage');
  assert.match(gap.gap, /No dependent path declared/);
});
