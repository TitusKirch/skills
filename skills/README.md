# Skills

Start with [a runnable case and its offline check](#evaluating-a-skill).

Skills are grouped into **categories** — one directory level between `skills/` and the skill itself:

```text
skills/
  <category>/
    README.md         # generated — the category's landing page
    <skill-name>/
      SKILL.md        # required — frontmatter + body
      REFERENCE.md    # optional — mechanics, recipes, config tables
      COORDINATION.md # work-loop units only — rules for queues, delegated workers, recovery and consensus runs
      DESIGN.md       # optional — why the skill is shaped this way
      <branch>/       # optional — one file per branch of a single config value; see below
      templates/      # optional — templates, prompts, scripts the skill ships with
      evals/          # optional — dev-only eval fixtures; stripped by skill-creator packaging & skills:link
```

| Category | Holds                                                                       |
| :------- | :-------------------------------------------------------------------------- |
| `repo/`  | Commits, pull requests, releases, dependency updates, upkeep passes.        |
| `work/`  | Issues, the AI implement/review loops, session handoffs, session summaries. |
| `docs/`  | Documentation, READMEs, agent instructions, terminal demos.                 |
| `meta/`  | Configuring the skills themselves.                                          |

Categories are a **display and navigation** device, not a namespace: a skill's `name` is still globally unique and unprefixed, and `pnpm skills:link` flattens them back into each of its destinations (`~/.claude/skills/` and `~/.agents/skills/`). Category membership comes from the filesystem; each category's title and description live in `CATEGORIES` in [`scripts/gen-skills.ts`](../scripts/gen-skills.ts) — adding a category means one entry there, or `pnpm skills:sync` fails loudly rather than silently dropping the folder.

## `SKILL.md` frontmatter

```markdown
---
name: skill-name
metadata:
  summary: Short one-liner shown in the root README skills table.
description: What the skill does and when to invoke it — imperative, keyword-rich, a short paragraph, ≤ 960 chars.
allowed-tools:
  - Read
  - Bash(git diff:*)
  - Bash(git log:*)
---

# Skill body

Instructions for Claude when this skill is invoked. Be specific about:

- When the skill should trigger.
- What inputs it expects.
- The steps to perform.
- What the final output should look like.
```

### Field notes

These skills track the [Agent Skills open standard](https://agentskills.io/specification); Claude Code layers its own extensions on top (its [frontmatter reference](https://code.claude.com/docs/en/skills)), and Cursor a smaller set of its own. Each field below is tagged **[standard]**, **[house]**, or with the clients that define it, so an author can tell portable from client-specific at a glance. **That client tag is a list, not a single name** — **[Claude Code]** where one client defines the field, **[Claude Code, Cursor]** where both do and both honour it as written. The singular form would assert something false about the shared fields, and a fourth tag would leave the reader still asking _which_ clients ([ADR-0015](../docs/99.adr/0015-tier-an-extension-by-the-clients-that-define-it.md)). What this repo publishes today is the standard core, two house fields (`summary` and `worker-role`), and one Claude Code extension (`disallowed-tools`, on the two unattended queue skills).

- **`name`** _(required)_ **[standard]** — 1–64 characters, lowercase `a-z`, `0-9` and single hyphens (no leading, trailing, or consecutive hyphen); must match the folder name. Used as the invocation slug.
- **`description`** _(required)_ **[standard]** — **capped at 1024 characters** by the standard; **this repo budgets 960**, non-empty. This is the text Claude reads to decide _when_ to invoke the skill, so write it as _when to act_, not _what the skill is_: imperative, keyword-rich, key use case first, a few sentences to a short paragraph — and include the trigger phrases (with their other-language variants) a user would actually say. Descriptions tend to grow past what helps; the standard's [optimizing descriptions](https://agentskills.io/skill-creation/optimizing-descriptions) is the guide. (Claude Code adds a second, softer budget: it truncates the combined `description` + `when_to_use` at 1,536 characters in the skill listing.)
  - **The 64 characters between the budget and the cap are the point.** A description gets edited whenever a trigger phrase is missing or a near-miss needs disambiguating, and 64 characters is about one trigger phrase plus its other-language variant — so that edit never has to be length-neutral. Writing to the cap instead makes every later edit a conformance risk, silently: the spec cap is a cliff, and a skill one character over is non-conformant while every check stays green. `pnpm skills:sync` and `pnpm skills:check` enforce the 960 budget, so going over is caught while the skill is still conformant.
- **`summary`** _(optional)_ **[house]** — this repo's own field, not part of the standard: the one-liner shown in the root README skills table, falling back to the first clause of `description`. It is read only by `pnpm skills:sync` when the artifacts are built — no agent ever sees it. It lives at `metadata.summary`, the standard's conforming home for a client-specific field like this (`metadata` exists for exactly this). The artifacts generated from the skill folders via `pnpm skills:sync` (CI runs `pnpm skills:check`) are never hand-edited: the root README table, each `skills/<category>/README.md`, `.claude-plugin/plugin.json`, `skills.sh.json`'s groupings, the [mirrored config contract](#reading-the-config--mirrored-not-linked), the [author-authority block](../scripts/authority-block.md) mirrored into each skill that reads third-party text, the [check-command contract](../scripts/verify-block.md) mirrored into each skill that runs the repo's gate, the [single-flight-lock spec](../scripts/worklock-block.md) mirrored into the two work-loop **unit** skills (the two queues name it instead — see below), the [plan-presentation rule](../scripts/plan-block.md) mirrored into each skill that puts a plan in front of a human, the [report-lead rule](../scripts/tldr-block.md) mirrored into each skill whose run **ends** in a report — a strict subset of the plan roster, since a skill leads with a result only where it closes by reporting one — and the [forge/host resolution rule](../scripts/forge-block.md) mirrored into each skill that drives a forge (the two queues name it instead, like the lock spec).

- **`allowed-tools`** _(optional)_ **[standard, Experimental]** — **pre-approval, not restriction.** The tools Claude may use **without stopping to ask permission** during the turn that invokes the skill; the grant clears on your next message. It does **not** narrow the toolset — every tool stays callable, and your permission settings still govern anything unlisted. Scope it the way `.claude/settings.json` rules do: `allowed-tools: Bash(git diff:*) Bash(gh pr view:*) Read` pre-approves exactly those, not a blanket `Bash`. **The scoped form is the default here, and a bare `Bash` is a named exception** — [`test/allowed-tools.test.ts`](../test/allowed-tools.test.ts) lists every skill still granting one together with the reason, and fails both on a skill missing from the list and on a stale entry, so the list can only shrink ([ADR-0017](../docs/99.adr/0017-make-a-blanket-bash-grant-a-named-exception.md)). Every reason left on that list is **permanent rather than a backlog** — the migration is finished, so nothing on it is pending a per-skill pass. **Which kinds of reason qualify is enumerated once, in that test, and pinned in both directions** (a kind no skill claims fails, and so does a skill claiming a kind the file does not list); this page does not restate them, and carries no count and no roster either. That is deliberate rather than an omission: a number or a name list in prose is the one claim the gate cannot read, and it is what went stale each time the exception list moved. **Scope by what the prefix can reach, not by what you mean it to do** — a rule is a command-prefix match, so `Bash(sh:*)`, `Bash(find:*)`, `Bash(git:*)` and `Bash(gh:*)` each pre-approve arbitrary execution (`sh -c …`, `find -exec …`, `git -c alias.x='!…' x`, `gh alias set --shell x …` then `gh x`); the same test rejects a rule headed by such a command, so a narrowing has to be real, and it holds the examples on this page to the same check. **A command that sends a request is granted as one exact command, or not at all.** For `gh api`, `glab api` and `curl` the arguments decide whether the call reads or writes, and they come _after_ any prefix — a prefix on `gh api` pre-approves `--method PUT` on a pull request's merge endpoint along with the read it was written for, and stopping the prefix at an endpoint does not help. A rule with no `*` matches one command string and nothing else, so a pre-approved read is written out whole, as in `Bash(curl -fsSL https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json)`. A call whose arguments differ per repo is left to ask. The test rejects a prefix on any of them and holds an exact rule to the skill's prose character for character, since an exact rule one flag off pre-approves nothing. **A skill that writes nothing pre-approves nothing that can.** `git log`, `git diff`, `git show` and `git rev-list` print — and write a file instead under `--output=<file>`, which a prefix rule covers like any other argument. In a skill that already commits or keeps a cache that is one more route to a write it has by design; in a read-only one it is the only write there is, so such a skill grants the exact read it drives (`Bash(git diff --stat)`) or lets the read ask. Which skills are read-only is derived from their grants and named in the same test. What a cleared prefix promises is bounded too — it says the spelling cannot reach an exec route through its **arguments**, not that a repository cannot supply one through configuration (`core.pager`, `diff.external`), which is why the durable controls are the ones below and not this list. Where the run **is** attended, leaving a command off is a deliberate choice and not an omission — `validate-skills` does not pre-approve `uvx` or `pip`, so installing the validator asks first. The scoped skills follow one rule, and it has two halves: **a write the skill's own confirmation step already gates is pre-approved; a write that reaches the forge or the remote asks.** Pre-approved on the first half — `atomic-commit`'s `git add`, `git apply` and `git commit`, `prune-branches`' `git branch`: every one a write the skill performs, and every one behind a confirmation it already promised in prose. Left to ask on the second — the deleting `git push` (`prune-branches`), `gh pr create` (`pull-request`), `gh pr merge` (`release`), `issue`'s three `gh issue` writes: the actions that leave the machine. So the one prompt a run stops on is the action a person was going to be asked about anyway. `gh api` is the case the rule has to answer out loud rather than by implication: [`report-skill-friction`](meta/report-skill-friction/SKILL.md) grants one exact read. [`issue`](work/issue/REFERENCE.md) leaves its sub-issue API calls to ask, including `--method POST` and `--method DELETE`. That split is consistent under the rule and **nothing enforces it** — which side a command falls on is per-skill judgement, not something the gate checks. Cache bookkeeping sits outside both halves: the `printf`, `mkdir` and heredoc `cat` that maintain the shared convention and catalog caches under the git common dir write nothing anyone would be asked about. **A grant is written at the narrowest prefix that covers every call the skill makes** — `Bash(git worktree list:*)` where that narrowing lands on a subcommand, `Bash(git branch --show-current:*)` where it lands on a flag — rather than granted at the parent and then explained away, so the enumeration above stays a list of writes the skills actually perform. The flag-anchored form is the more brittle of the two, because a flag can be reordered where a subcommand cannot; it holds where the call has one shape and no variants, which is a property of that call site rather than of the rule. **The subcommand half of that rule is read by the same test**, which parses the commands each skill's own `SKILL.md` and `REFERENCE.md` show it running and fails a rule sitting a subcommand above every call under it — so `Bash(git worktree:*)` cannot come back over a skill that only ever runs `git worktree list`. It also fails a rule no recipe demonstrates at all, with the same named-exception list and written reason a blanket grant costs. The flag half stays a review matter on purpose: demanding a flag anchor wherever a skill's calls happen to share one would sweep `jq -er`, `printf %s` and twenty more into the brittle form, which is the opposite of what "holds where the call has one shape" says. None of this **restricts** anything: an unlisted command still runs once someone says yes, so what the scoped form buys is a smaller silent surface, not a boundary. The standard writes it as a space-separated string; Claude Code also accepts a comma-separated string or a YAML list. **The list form is a deliberate deviation, not an oversight**: an entry such as `Bash(gh pr list:*)` contains spaces itself, so the standard's space-separated form cannot carry it without changing what it means, and splitting it mechanically would. What the list is known to do is stated per client, never assumed: Claude Code reads it, the standard's own validator (`skills:conformance`) accepts it, and Codex loads every skill carrying it; whether a client honours the pre-approval is that client's documented behaviour, not something this repo tests. The standard flags the field itself **Experimental** ("support for this field may vary between agent implementations"), so despite the [standard] tag it is no portability guarantee — and every skill here depends on it.
- **`disallowed-tools`** _(optional)_ **[Claude Code]** — the field that **actually restricts**: tools **removed from Claude's pool** while the skill is active (cleared on your next message). This is the real "keep the skill away from X" control — e.g. `AskUserQuestion` on an unattended queue skill, where a question nobody answers would hang the run. Where a tool is named in both, `disallowed-tools` wins. Not part of the open standard — which is why saying "nobody is at the terminal" to every client is the config key not this field ([shared config](#shared-config)).
  OpenCode ignores both `allowed-tools` and `disallowed-tools`; configure its effective controls in `opencode.json` or an agent's `permission` block. The two queue skills ship OpenCode agent templates that deny `question` and built-in `task` for unattended runs.
- **`license`** _(optional)_ **[standard]** — the license applied to the skill: a license name, or a reference to a bundled license file.
- **`compatibility`** _(optional)_ **[standard]** — up to 500 characters stating environment requirements (intended product, required system packages, network access). All these skills omit it.
- **`metadata`** _(optional)_ **[standard]** — a string-to-string map for properties the standard does not define; the conforming home for a house field such as `summary`.

Clients define further frontmatter beyond `disallowed-tools` — thirteen more from Claude Code (`when_to_use`, `model`, `effort`, `hooks`, `paths`, `argument-hint` and the rest), plus Cursor's legacy `globs` — none of which these skills use today. The **complete** list, and which client defines each, is the extension matrix in [`validate-skills`](meta/validate-skills/REFERENCE.md#the-extension-matrix); adopt a field only after adding it there, or this repo's own conformance gate will call a deliberate choice malformed.

Two things that list makes visible and a per-client reading does not. **"Claude-only" is not always true** — `paths` and `disable-model-invocation` are Cursor's fields too, with the same names and meanings, so they cost less portability than the rest. And **extending need not cost conformance at all**: Codex keeps `SKILL.md` to `name` and `description` and puts its extensions in a sidecar at `<skill>/agents/openai.yaml`, which the standard permits outright. Where the job is UI naming, an invocation policy or a tool dependency, that sidecar does it for free.

## Naming

- Folder name = skill name = kebab-case.
- **The category carries the grouping, so the name should not.** A skill in `docs/` is `write-docs`, never `docs-write`. Where a family genuinely reads as one unit, keep the shared stem in the name (`implement-issue`, `implement-issue-queue`) — that pairs the two halves of a loop, which a folder alone would not.

## Shared config

Skills read one optional project config. The default is `.tituskirch-skills.{json,yaml,yml}` committed at the project root. A [confirmed private file](../docs/8.configure-and-check/1.update-tituskirch-skills.md#keep-a-customer-checkout-clean) replaces it for preferences only. Keep the tracker selection independent. Add only settings that differ from detected or built-in defaults. See the [schema](../tituskirch-skills.schema.json) and point `$schema` at the raw URL for editor autocomplete.

```json
{
  "$schema": "https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json",
  "language": "de",
  "pr": { "base": "dev" },
  "issue": { "tracker": "github" }
}
```

Resolution per setting: **config → native/detected → built-in default** — absent config means today's behavior. An unset `pr.base` resolves to `dev` where the remote has it, then to the remote's default branch. Shared preferences include `language`, `verify` and `verifyRefs`. Forge operations verify the code destination from Git and the authenticated provider client. Each skill documents only the keys it reads, in its own `REFERENCE.md`:

- [`atomic-commit`](repo/atomic-commit/REFERENCE.md#config) — `language`, `commit.language`
- [`pull-request`](repo/pull-request/REFERENCE.md#config) — `language`, `pr.*`
- [`issue`](work/issue/REFERENCE.md#config) — `language`, `issue.*`
- [`refine-issue`](work/refine-issue/REFERENCE.md#config) — `language`, `issue.language`, `work.*`
- [`design-brand`](docs/design-brand/REFERENCE.md#config) — explicit operator authorization for its pair
- [`release`](repo/release/REFERENCE.md#config) — `language`, `release.*`, `pr.base`
- [`triage-security`](repo/triage-security/REFERENCE.md#config) — `language`, `pr.base` and `issue`
- [`merge-deps`](repo/merge-deps/REFERENCE.md#config) — `language`, `verify`, `verifyRefs`, `mergeDeps.*`
- [`review-external-pr`](repo/review-external-pr/REFERENCE.md#config) — `language`, `verify`, `verifyRefs`, `trust`, `work`, `work.tracker`, `issue.tracker`, `pr.base`, `mergeDeps.gitlab.bot` (owns no section of its own)
- [`prune-branches`](repo/prune-branches/REFERENCE.md#config) — `language`, `pr.base`, `pruneBranches.*`
- [`update-deps`](repo/update-deps/REFERENCE.md#config) — `language`, `verify`, `verifyRefs` (owns no section of its own)
- [`optimize-ci`](repo/optimize-ci/REFERENCE.md#config) — `language`, `verify`, `verifyRefs`
- [`prune-comments`](repo/prune-comments/REFERENCE.md#config) — `language`, `verify`, `verifyRefs`, `pr.base` (owns no section of its own)
- [`maintain-repo`](repo/maintain-repo/REFERENCE.md#config) — `language`, `verify`, `verifyRefs`, `pr.base` and `maintainRepo.schedule`
- [`handoff`](work/handoff/REFERENCE.md#config) — `language` (owns no section of its own)
- [`write-contributing`](docs/write-contributing/REFERENCE.md#config) — `language`, `verify`, `pr.base` (owns no section of its own)
- [`write-agent-instructions`](docs/write-agent-instructions/REFERENCE.md#config) — `language`, `verify`, `pr.base` (owns no section of its own)
- [`tldr`](work/tldr/REFERENCE.md#config) — `language` (owns no section of its own)
- [`write-docs`](docs/write-docs/REFERENCE.md#config) — `language`, `docs.*`
- [`write-readme`](docs/write-readme/REFERENCE.md#config) — `docs`, `docs.url`
- [`compact-readme`](docs/compact-readme/REFERENCE.md#config) — `docs`, `docs.url`
- [`write-devcontainer`](repo/write-devcontainer/REFERENCE.md#config) — `language`, `verify`, `verifyRefs` (owns no section of its own)
- [`sync-template`](repo/sync-template/REFERENCE.md#config) — `language`
- [`implement-issue`](work/implement-issue/REFERENCE.md#config) — `language`, `verify`, `verifyRefs`, `verifyTiers`, `verifyCi`, `work.*`, `pr.base`
- [`implement-issue-queue`](work/implement-issue/REFERENCE.md#config) — shares `implement-issue`'s `work.*` config
- [`review-issue`](work/review-issue/REFERENCE.md#config) — `language`, `verify`, `verifyRefs`, `verifyTiers`, `verifyCi`, `work.*`, `work.review.*`
- [`review-issue-queue`](work/review-issue/REFERENCE.md#config) — shares `review-issue`'s config
- [`refine-issue-queue`](work/refine-issue/REFERENCE.md#config) — shares `refine-issue`'s config, plus `trust.refine`
- [`decide`](work/decide/REFERENCE.md#config) — `language`, `grilling` (owns no section of its own)
- [`recover-ci`](work/recover-ci/REFERENCE.md#config) — `language`, `verify`, `verifyRefs`
- [`report-loop`](work/report-loop/REFERENCE.md#config) — `language`, `trustedBots`, `work.*` (owns no section of its own)
- [`solve-problem`](work/solve-problem/REFERENCE.md#config) — `verify`, `verifyRefs`
- [`supervise-repo`](work/supervise-repo/REFERENCE.md#config) — `language`, `superviseRepo.*`, `maintainRepo.schedule`, `pr.base`, `work.*`
- [`triage-inbox`](work/triage-inbox/REFERENCE.md#config) — `language`, `issue.language`, `trust`, `triageInbox.*`, `work.*`
- [`triage-issue-queue`](work/triage-issue-queue/SKILL.md#config) — `work.triage.enabled`, `work.labels`, `work.cap`, `taskAllowance`
- [`triage-issue`](work/triage-issue/REFERENCE.md#config) — `language`, `issue.*`, `work.*`, `trust.refine`, `trustedBots`
- [`address-review`](repo/address-review/REFERENCE.md#config) — `language`, `verify`, `verifyRefs`, `trustedBots` (owns no section of its own)
- [`report-skill-friction`](meta/report-skill-friction/REFERENCE.md#config) — `language` (owns no section of its own)

`update-tituskirch-skills` also carries the mirrored config block and resolver, but as the config's **author** rather than a consumer — it manages the file rather than reading it, so it sits outside this reader list.

`update-tituskirch-skills` and `sync-template` share the [records schema](../tituskirch-skills.records.schema.json) outside config resolution. Read and write `.tituskirch-skills.records.json` at the [selected location](../docs/8.configure-and-check/1.update-tituskirch-skills.md#repository-records). Give every key the resolver retires a rule in [`migrate.py`](meta/update-tituskirch-skills/templates/migrate.py). A test compares both.

Batch skills share the optional root `taskAllowance` across a task's stages and restarts. Explicit
`work.cap` and `triageInbox.cap` values remain as scoped ceilings. Dependency merge submissions
have their own `mergeDeps.cap`. See [Limit a batch task](../docs/2.ai-work-loop/1.run-the-ai-work-loop.md#limit-a-batch-task).

Auto-detected data (commit conventions, issue catalogs) is cached separately under `tituskirch-skills/` in the git common dir — never committed, TTL-disposable.

## Reading the config — mirrored, not linked

**A skill may not link out of its own folder.** Standalone skills carry the guidance they need from the sources below. A staged shared variant can use [named guidance from its validated core](#shared-guidance-preview).

The config contract lives in [`scripts/config-block.md`](../scripts/config-block.md). `pnpm skills:sync` mirrors it into each `<skills-config>` block. Every skill that names [`scripts/resolve-config.sh`](../scripts/resolve-config.sh) receives a bundled copy or a shared entry. `pnpm skills:check` detects drift.

[`scripts/verify-run.sh`](../scripts/verify-run.sh) runs one command against a source snapshot inside a bubblewrap namespace. Its record binds green, red or unavailable to the source it used. With `verifyRefs`, the snapshot is a Git repository with those refs.

[`scripts/worklock.sh`](../scripts/worklock.sh) owns the checkout's lock operations. The mirrored lock spec has two parts, one for every run in `REFERENCE.md` and one for coordination in `COORDINATION.md`. It names the script so a client can check and run one command per operation.

[`scripts/work-loop.sh`](../scripts/work-loop.sh) owns the fixed procedures used by the work loops and their coordinators. Each procedure is one command.

**The base refresh** lives at [`scripts/fetch-base.sh`](../scripts/fetch-base.sh). `pnpm skills:sync` copies it into every skill that names `templates/fetch-base.sh`. Use it wherever a skill fetches a base to start a branch, open a request or push, and read the commit it prints. A plain `git fetch` also applies the user's own fetch mappings, which can move local branches, and a short `origin/dev` can name a local branch.

**The brand renderer** lives at [`scripts/brand.py`](../scripts/brand.py). `pnpm skills:sync` copies it into `build-brand` and `design-brand` for builds and previews.

The two README skills and setup share the [published documentation URL rules](../scripts/docs-url-block.md), mirrored into their references by `pnpm skills:sync`.

**One exception, and what earns it.** A skill that cannot **run** alone — it names a required sibling and verifies that sibling is installed before any state change — may name that sibling's `REFERENCE` or `COORDINATION` for a contract instead of mirroring it. The two queue skills are the case: `implement-issue-queue` checks for `implement-issue` and `review-issue-queue` for `review-issue`, both before the lock, so no path reaches the config contract or the lock spec with the worker absent. They name both rather than carry either in a `SKILL.md` with no `REFERENCE.md` to keep it out of the unconditional load path. **Installable alone is untouched** — nothing they ship points out of their folder, the resolver included, and `test/isolation.test.ts` still enforces it. Naming a skill is not linking to a path.

**The boundary is a tag, not an HTML comment.** A `SKILL.md` is a prompt, so where a block ends should be visible to the model reading it rather than hidden in a comment it may skip. It carries **no attributes** — naming its source file or the command that writes it would point at things the installed skill does not have, the same mistake as linking out. The tag is matched by name, so an attribute added later still cannot orphan a committed block:

```markdown
<skills-config>
…
</skills-config>
```

Two consequences worth knowing before editing a skill:

- **Never edit a mirrored block or a skill's `resolve-config.sh`** — edit the source in `scripts/` and re-run the sync, exactly as with the generated tables.
- **Reaching for a cross-skill link is the signal** that the content belongs in the mirrored block instead. Where it is genuinely a "see also", the rule is [name the skill, never a path](#referring-to-another-skill) — the mirrored block is what a shared _contract_ costs, and a bare name is what a shared _pointer_ costs.

For committed settings the resolver reads HEAD or the revision named by `--revision`. Ordinary config reads require `jq`. Use `--get KEY --default VALUE` to distinguish absence from an explicit `false`, `--detect` for advisory values and sources, `--explain` for decisions and `--check ACTION` before relevant work. Stop on any nonzero exit. Add coverage in [the resolver tests](../test/resolve-config.test.ts) when these rules change.

Only the committed project can supply standing grants. Verify them at the pushed revision for the selected destination. Detection, global settings and private files grant nothing. Before upgrading, drain active runs and let [`update-tituskirch-skills`](meta/update-tituskirch-skills/REFERENCE.md#config-migration) migrate retired settings and ask about lost bounds. Clear `TITUSKIRCH_SKILLS_PROFILE` before resuming.

Use `TITUSKIRCH_SKILLS_UNATTENDED=1` for an explicitly unattended invocation and propagate it through retries, workers and restarts. `--attended` reports the choice. CI alone makes no decision. Follow the [shared allowlist](../scripts/config-block.md). Skip and report actions that still need confirmation.

Delegation uses T3 Code (`delegate_task`). Verify provider, purpose, client, checkout, model, effort, sign-in and restrictions before claiming. The [worker guard](../scripts/worker-guard.py) records operator restrictions privately for this clone. It can deny a launch and never authorizes one.

**No skill pre-approves the scripts it ships — and that is a decision, not a gap.** Running one is `sh <skill>/templates/resolve-config.sh` (or `worklock.sh`, `verify-run.sh` or `work-loop.sh`): a command headed by `sh`, at a path that is different in every installation. An exact rule cannot name a path it does not know. A pattern that matched the script under any path would be a grant headed by an exec-capable command, as `Bash(sh:*)` is, and [ADR-0036](../docs/99.adr/0036-refuse-a-grant-headed-by-an-exec-capable-command.md) refuses it: it matches a file of that name in any repo that brings one, and pre-approves running it. So a skill with a scoped `allowed-tools` list **asks** the first time it calls its script, and a client with nobody to answer — a headless run, a queue driver — refuses the call.

**Whoever runs unattended grants the scripts themselves, by the path they are installed at** — in their own client settings, where the path is known and the grant is theirs to give. The commands to allow there, each as the exact string or as that path followed by its arguments:

```text
sh /abs/path/to/skills/implement-issue/templates/resolve-config.sh
sh /abs/path/to/skills/implement-issue/templates/worklock.sh …
sh /abs/path/to/skills/implement-issue/templates/verify-run.sh …
sh /abs/path/to/skills/implement-issue/templates/work-loop.sh …
```

The eval harness does exactly this for its own runs, anchored at the directory it built the bundle in (`scripts/eval-run.ts`). A report that says a script "was refused" in an unattended run is this rule at work, not a broken skill.

## Referring to another skill

Every skill installs **on its own**, so a reference to a sibling is the one place a skill assumes something about its install environment — the referenced skill may simply not be there. Three rules follow: one about the **form** of the reference, one about **declaring** its kind, and one about **which kind it may be**. All three are house rules: the open standard says nothing about any of them, so `validate-skills` reports a breach as a **house-style** finding, never a spec violation.

### Name the skill, never a path

**A path is a path whether or not it is a link.** All three of these name a file that does not exist on an installed copy:

| Form                                 | Example                                      |
| :----------------------------------- | :------------------------------------------- |
| A relative link out of the folder    | `[…](../review-issue/REFERENCE.md)`          |
| An absolute install path             | `~/.claude/skills/review-issue/REFERENCE.md` |
| A bare path in prose, no link at all | `` `review-issue/REFERENCE.md` ``            |

So **name the skill and drop the path** — `` `review-issue` ``, not a pointer into its folder. An agent that has the skill installed can open it; one that does not gains nothing from a dangling path. Where a specific document is meant, name it by skill and heading in prose rather than by path. `test/isolation.test.ts` enforces the first form only — it reads `](…)` targets, so the prose path in the third row slips past it, and that repo-local test does not travel to repos consuming these skills at all. `validate-skills` covers what the test cannot.

### A call declares required or optional

A reference that is a **call** — the run hands work to that skill, or depends on it to proceed — states **which kind it is** and **what happens when the skill is absent**:

- **Required** → the run **stops**, naming the missing skill and why it cannot continue. A required call that says nothing fails somewhere mid-run instead of up front.
- **Optional** → the **fallback** is stated: what the run does instead — degrade, skip that pass, carry on. `issue` → its interview engine is the model to copy: "If the named engine is not installed, skip this pass and draft as today."

A reference that is only a **mention** — naming another skill as whose job something is ("committing is `atomic-commit`'s job", "the complement to `write-readme`") — is **not** a call and needs no declaration. What decides it is whether the run _hands over work_, not whether the name appears: adding a required/optional declaration to a mention is as wrong as omitting one from a call.

### Optional is the default; required is the exception

[ADR-0003](../docs/99.adr/0003-mirror-shared-content-into-each-skill.md) keeps each folder installable alone. A **required** call means the workflow cannot start without the provider. Check it before any work. For an **optional** call, document the fallback at the point of use.

| The call names                                                                  | Kind         | Why                                                                                        |
| :------------------------------------------------------------------------------ | :----------- | :----------------------------------------------------------------------------------------- |
| **External skills** such as `grilling`                                          | **optional** | Each caller keeps its fallback. Only workspace discovery has an exception.                 |
| **Workspace discovery** — `supervise-workspace` → `forgemap`                    | **required** | The workspace uses the complete local Forgemap listing as its sole source of repositories. |
| **Repository supervisor** — `supervise-workspace` → `supervise-repo`            | **required** | Each selected checkout needs its own supervisor.                                           |
| **Other siblings** — `atomic-commit`, `pull-request`, `write-docs`, …           | **optional** | Each caller can start without the sibling and has a fallback.                              |
| **A queue's worker** — each queue calls its corresponding unit                  | **required** | A drain needs its worker to do the work. Check before config or locks.                     |
| **Triage intake** — `triage-issue-queue` → `implement-issue`                    | **required** | Binds worker coordination and work accounting before intake.                               |
| **CI recovery** — `recover-ci-queue` → `implement-issue`, `review-issue`        | **required** | Binds worker coordination and current PR evidence without running either issue loop.       |
| **Lifecycle source** — `review-issue`, `review-issue-queue` → `implement-issue` | **required** | Both reviews use its lifecycle, reconcile, feedback and artifact-binding contracts.        |
| **ADR source** — `prune-adrs` → `write-adr`                                     | **required** | Pruning and imports use its decision and format rules.                                     |

An **optional** call can still have a costly fallback. For example, if `implement-issue` cannot resolve a rebase conflict and `resolving-merge-conflicts` is unavailable, the issue becomes `blocked`. Work could begin without that provider. A **required** call means the whole workflow needs its provider from the start. State the stop or fallback where you name the provider.

### Installed declarations

The dependency contract supersedes the former “Prose, not frontmatter” rule. Keep the call and its fallback or stop condition together in `SKILL.md` or `REFERENCE.md`. Mark the call with **Required** or **Optional** followed by its backticked name. A configurable optional call adds `via` and the backticked config key after the default name. Ordinary mentions need no marker. Run `pnpm skills:sync` to project those declarations into each folder's `dependencies.tsv`. The gate rejects drift, required cycles and any other required call outside the catalog. Leave the client-specific `compatibility` field unused for this contract.

The tab-separated file starts with `skill` and the skill name. `required` rows name a sibling. `optional` rows identify the binding, its default skill and whether that default is a sibling or external. `candidate` rows let configurable calls recognize a catalog sibling selected by an override. `file` rows identify operational files checked for completeness. A skill with no dependencies has no `required`, `required-external`, `optional` or `core` rows. A shipped config resolver adds a `core` row naming the capability, required integer interface version, `standalone` binding and bundled entry path.

Only `supervise-workspace` may emit a `required-external` row, naming `forgemap`. Validate exactly one local, correctly named, model-invocable provider in the active registry. It needs no `dependencies.tsv`. Setup and doctor report a missing requirement and never fetch it. Check the CLI and listing separately. Recheck the same bindings before dependent actions and on resume. A missing, ambiguous or changed provider stops new starts. Keep recovery state. Other callers keep Forgemap optional.

An adopted shared variant uses `shared` and an installed provider name in its `core` row. A provider's `capabilities.tsv` maps each capability to its relative entry path. The entry declares the integer versions it offers on a line such as `# skill-capability: resolve-config 1 2`. Version membership is exact. A sibling needs its declared name and a complete installation. A copied or linked standalone consumer satisfies its core requirement with its bundled entry. See [ADR-0054](../docs/99.adr/0054-pilot-a-shared-core-for-standalone-skills.md).

Use the skill's `templates/check-dependencies.sh` before locks, claims or other writes. Pass the caller as installed, plus any other roots from its active skill registry as repeatable `--scope <root>` arguments. The caller's installation root is implicit. Multiple links to one provider resolve to that provider. Competing providers, incomplete installations and required cycles stop the affected workflow with a dependency chain. Only required edges participate in cycles.

Keep the successful bindings in memory. Use the returned provider paths and pass the bindings to the same check as `--recheck "$bindings"` before a dependent action. A changed provider stops further dependent actions. After a run has acquired state, follow its existing ownership and cleanup rules. The check is read-only and needs no coordination lock.

Check enabled optional branches with `--optional <name-or-config-key>` and pass an explicit selection with `--candidate "$value"`. For fixed integrations, pass the declared binding alone when enabled. Skip discovery when disabled. On validation failure, take its documented fallback. The check never reads config values or operates on unrelated installations. Tools, CLIs and MCP servers still use their workflow's availability checks.

### Shared work helpers

The default distribution for work-helper consumers binds the resolver and the helpers each skill executes to `tituskirch-skills-core`. The shipped entry points keep their `templates/` paths. The actual implementations come from the versioned provider under `cores/tituskirch-skills-core/`. The remaining skills keep their existing bindings. [ADR-0062](../docs/99.adr/0062-share-work-loop-helpers-through-the-core.md)

Use the setup install operation with the release's skill category directories and `cores/` as source roots. Select one workflow or the suite. The core carries a `SKILL.md` and an entry in the plugin manifest, because installers list nothing else. It is no catalog skill, and clients are told not to offer it. A manual copy needs the required sibling folders and the core from the same release in an active registry root. `pnpm skills:link` links the core and the skills together. Use setup's `doctor` to check the selected scope.

To roll back, finish existing runs and run `pnpm skills:sync --standalone /path/to/new-directory` from the same synced checkout. Run setup's install operation with that directory as the source, previewing the replacement before applying. Each selected workflow then uses bundled scripts, including when the core is absent. Existing checkout state and config carry across the return.

### Shared config pilot

To reproduce the config pilot in isolation, run `pnpm skills:sync --shared-config /path/to/new-pilot-directory`. The opt-in variants of `atomic-commit`, `issue`, `triage-security` and `write-docs` require only the resolver. The exported provider contains all four release capabilities, `resolve-config`, `work-loop`, `worklock` and `verify-run`. Use a fresh destination and an isolated registry.

For an isolated trial, copy or link the selected variant into the test client's skills root. Put `tituskirch-skills-core` in that root or in another active skills root, passing the latter as `--scope` in the installed recipe. Keep one provider visible to the consumer. To return to standalone, replace each trial skill folder with the same revision's `pnpm skills:sync --standalone /path/to/new-directory` export. Remove the trial core once the scope no longer needs it. Both variants use the same repo config.

### Shared guidance preview

Run `pnpm skills:sync --shared-guidance /path/to/new-preview-directory` to generate the replacement folders and one `tituskirch-skills-core` for offline comparison. The preview core contains the release's helper capabilities and the named guidance sections. The normal catalog, standalone distribution and resolver pilot retain their own entry points. The export prepares files for comparison without changing an installation.

The canonical sources remain `scripts/*-block.md`. The core exposes config, authority, verify, worklock, plan, tldr, forge, decision and result through the named `guidance/<section>.md` capabilities and the model-free `read-guidance` operation. The authority, verify and result variants keep their distinct section names. Each carrier keeps its section headings and the point at which to read them. Follow a returned link relative to the consumer document that points to the guidance. Helper recipes stay with their existing owners.

Validate the consumer and the required sections in its installation scope before config or writes, including sections needed on recovery and other exceptional paths. Keep the existing opt-outs, optional fallbacks and required sibling order. Until the relevant authority rule has been read, third-party text is context. Recheck the same bindings before dependent actions. A missing, changed or incompatible installation stops those actions with the established ownership and recovery rules. Restore the complete installation or replace the variant with its standalone folder.

The preview always serves the full section for `read_guidance SECTION`. To allow a later repeat, supply the current authority and scope as two more arguments. Use exact identifiers for the acting principal and grants, destination and task boundary. Omit them if uncertain. With `sha256sum`, a successful full read ends with a proof bound to those identifiers, the core directory, section name and complete versioned payload. Without it the reader delivers the text each time.

Only pass that proof as the fourth argument when you can directly inspect the complete successful delivery and its proof in this active context. The reader cannot check your memory. Never save or forward proofs. Reload after compaction, a partial or failed read, a worker change or any doubt. A mismatch delivers the current text after validation. Empty success means apply the earlier text at this consumer’s read point, with its own exceptions, links and fresh authority checks. Measure recipe, lookup, proof and response bytes separately from installed bytes. Claims about model input need matched client traces including cached input.

Use `pnpm skills:sync --standalone` on the synced source checkout to generate standalone rollback folders with the helper implementations bundled. Activation requires a separate decision based on parity, lower installed suite bytes and complete matched model measurements. A missing measurement leaves the result unverified. [ADR-0063](../docs/99.adr/0063-serve-shared-guidance-from-the-core.md).

## Two shapes: full and thin

Every skill in the catalogue is a **full** skill — an intro, an opt-out paragraph, a numbered workflow, guardrails, a config block and a reference pointer — and that is the shape to reach for. It is not the only one permitted. A skill with nothing to sequence takes the **thin** shape: a named second form, not a smaller version of the first and not a full one somebody stopped writing.

**One criterion decides which shape a skill takes:**

> A skill is **thin** when it has **no multi-step procedure** — it carries a single rule, or it reaches for exactly one other skill. The moment it has an ordered workflow, it is a **full** skill and takes the full shape.

That line is what the form is for. Without it, "thin" becomes the word for "unfinished": the next author opens a two-paragraph `SKILL.md` and reads abandoned work to complete rather than a complete skill to leave alone.

**Delegating is not what makes a skill thin — having nothing to sequence is.** The two `*-queue` skills implement nothing themselves and hand every issue to a worker, and both are **full** skills by this criterion: each carries an ordered workflow, a lock protocol and a report. Where older text calls one of them "thin" — [ADR-0020](../docs/99.adr/0020-separate-installable-alone-from-runnable-alone.md) does, and ADRs are append-only records of what was decided when — it means _delegating_, in the loose sense that predates this section. Read the criterion above, never the adjective.

What changes for a thin skill, and what does not:

- **The frontmatter contract is unchanged**, house field included. `name` and `description` are required by the standard, and `metadata.summary` is read by `pnpm skills:sync` to build the README tables — so a thin skill that drops it breaks the generated artifacts rather than merely looking sparse. There is nothing to relax here.
- **The opt-out paragraph and the `<skills-config>` block fall away by themselves**, and need no exception written for them. Both exist only in a skill that reads `.tituskirch-skills.json`; a thin skill reads none, so it is simply absent from the mirrored-block rosters in [`test/isolation.test.ts`](../test/isolation.test.ts) — the same as every other config-free skill here today. A thin skill that _did_ read config would be carrying a procedure, which the criterion above already sends to the full shape.
- **Reaching for one other skill is still a call**, so it declares [required or optional](#a-call-declares-required-or-optional) and what happens when that skill is absent. In a thin skill that declaration is most of the body rather than a line inside it.

**Nothing takes this shape today**, and that is not an argument against having it: the form exists so the first skill that qualifies is written as complete, instead of being padded into the full shape or shipped looking half-done. [ADR-0022](../docs/99.adr/0022-permit-a-thin-shape-for-alias-style-skills.md) records the decision and the alternative it beat.

## Adding a new skill

Create `<category>/<skill-name>/SKILL.md` per the frontmatter contract above — in the full shape unless it meets the [thin criterion](#two-shapes-full-and-thin), and using an existing skill of that shape as a structural reference — then run `pnpm skills:sync` to regenerate the root [`README.md`](../README.md) skills table, the category's `README.md`, the `skills` array in [`.claude-plugin/plugin.json`](../.claude-plugin/plugin.json) and the groupings in [`skills.sh.json`](../skills.sh.json) — never hand-edit any of them. The new skill's [size](#size) has to be paid for in the same change. Full workflow: [`CONTRIBUTING.md`](../CONTRIBUTING.md).

## Known deviations / open by design

A few skills depart from the layout above on purpose, and one frontmatter question is settled in principle but still open per skill. Recorded here so the next author copying a skill treats these as deliberate, not drift to "correct" blindly:

- **Supporting files are distributed unevenly.** `DESIGN.md` exists only where a skill's own shape was argued out, and nothing in a skill points at it ([ADR-0037](../docs/99.adr/0037-keep-a-skills-rationale-in-its-own-design-file.md)). The two queue skills (`implement-issue-queue`, `review-issue-queue`) carry their author-authority and plan blocks inline in `SKILL.md` and ship **no `REFERENCE.md`** — for them the drain _is_ the whole skill, and the two biggest contracts they would otherwise mirror (the config block and the lock spec) they [name on their worker](#reading-the-config--mirrored-not-linked) instead. Splitting a `SKILL.md` into a `REFERENCE.md` is a structural refactor (byte-identity, sync, mirrored-block boundaries), not a mechanical alignment, so it stays a per-skill judgement.
- **Reference chains run two levels deep, and stop there.** The standard recommends keeping file references **one level deep** — what `SKILL.md` points at should not itself require opening something else. Most skills go one hop further: `SKILL.md` → `REFERENCE.md` → `templates/…`. That hop is what [mirrored, not linked](#reading-the-config--mirrored-not-linked) costs — a skill has to be installable alone, so `resolve-config.sh` and the document templates ship **inside** the folder, and the `REFERENCE.md` documenting the contract is where they are named. What bounds the depth is **what the second hop lands on**: an asset the agent runs or fills in — `templates/resolve-config.sh`, `handoff`'s and `write-docs`'s document templates, `write-readme`'s skeleton — never another document to read. So **sibling documents are not cross-linked**: `SKILL.md` links `REFERENCE.md`, `DESIGN.md` and any branch file, and none of them links another, so each is entered from `SKILL.md` and read straight through — where one has to reach another it **names** the file or the section instead, which is a citation rather than a hop. The work-loop units are the exception: their `REFERENCE.md` and `COORDINATION.md` link each other's sections, because a run loads single sections of both ([ADR-0076](../docs/99.adr/0076-keep-coordination-rules-in-a-second-file.md)). Flattening the chain instead would mean inlining the config contract into every `SKILL.md` that reads the config — exactly what the mirrored block exists to prevent. Advisory either way: these are spec recommendations, not requirements, and `skills-ref` reports zero violations.
- **`allowed-tools` content is settled per skill, and the migration that settled it is finished.** The frontmatter contract settled the field's _semantics_ — pre-approval, not restriction (see the [field note](#field-notes) above) — while **what each skill declares** stayed a per-skill decision rather than one list for the whole catalogue, because rewriting the catalogue's tool lists on a guess would have been a large, likely-wrong diff. What changed is which form a skill gets for free. [ADR-0017](../docs/99.adr/0017-make-a-blanket-bash-grant-a-named-exception.md) made the scoped form the default and a blanket `Bash` a **named exception**, enumerated with its reason in [`test/allowed-tools.test.ts`](../test/allowed-tools.test.ts) and pinned in both directions — so a new skill cannot inherit the blanket grant by copying its neighbour. What is left is not a backlog: each skill still granting one does so for a reason that will not expire. **Which skills those are is the test's to say, not this page's** — a roster here is a second copy that goes stale the moment the list moves, which is exactly how this bullet came to name two skills long after eleven were scoped.

- **"Invoke manually only" means an explicit request, not a slash command.** A user who writes "clean up our ADR log" has asked for the task as clearly as `/prune-adrs` would, so these skills set no client switch that limits them to a named invocation (`disable-model-invocation`, Codex's `allow_implicit_invocation`, OpenCode's `opencode/autoinvoke`). What "manual" forbids is the skill starting **unasked** — on a push, a stale lockfile, a feature that looks done.
- **Which client versions carry a promise is stated in the root README's per-client table, nowhere else.** A promise exists only where a probe runs: OpenCode at the version `scripts/toolchain-versions.json` pins, Claude Code for reading `AGENTS.md` from v2.1.277, the `skills` installer at the version `package.json` pins, Codex's execution policy where its CLI is installed. OpenCode V2 and Cursor are supported as documented, and the table says so rather than implying a test.
- **A direct push to `dev` is checked after it lands, not before.** The work loop's `branch:dev` mode commits straight to the integration branch; CI's `push: dev` trigger then checks it on the server, so a break is visible but not prevented. The local `pnpm verify` stays the gate that runs before the push, and only the newest of rapid pushes gets a result, because the older run is cancelled — the head the rollup PR carries.

## Size

`pnpm skills:check` measures two installed suites against equivalent installations from a pinned, trusted revision. Standalone uses each revision's generated standalone catalog, including its bundled helpers. For revisions predating the standalone exporter, it measures the regular catalog. Shared substitutes the revision's shared variants and counts the provider once. The trusted target determines which variants it shipped or staged. Each suite pays for its own growth. Single-skill totals include the transitive required installation and its shared provider where applicable.

Count the bytes of every shipped file at its installed path, including repeated copies, pointers, Markdown, declarations and runtime assets. Copied and supported linked installs count the same file contents. Skip each skill's root `evals/` folder and any outer installer metadata. Missing files, escaping or cyclic links, and incomplete dependencies stop the comparison. Run `pnpm skills:sync --size-report` on a synced tree for both totals, per-file byte deltas, and single-skill rows.

`pnpm skills:sync` regenerates the source measurements in [`scripts/skill-sizes.json`](../scripts/skill-sizes.json). These retain the per-skill Markdown and canonical block counts for drift checks. The counted `SKILL.md` must stay under 20,000 bytes. An existing over-limit file can only shrink from its trusted ceiling. Crossing below the limit retires that ceiling.

### Trusted target and cutover

Before local verification, fetch and incorporate `origin/dev`. For promotion, incorporate `origin/main` and set `SKILL_SIZE_TARGET=main`. A dev push uses its verified pre-push SHA. Pull request verification uses the combined candidate's first parent, checks the other parent against the event head and verifies the target parent's membership in the fetched target history. The offline merge-group check binds the event's candidate and its base in the fetched target history. Recheck if the candidate or target changes. Protected serial landing stays in force.

When `main` predates dependency manifests, the first promotion from this repository's `dev` must fit both the old regular catalog and its source total. Count the current regular catalog with the shipped core once. For each later export, use the smaller of two measurements from `dev` history. Measure the input to the first installed-size check and the last incorporated `dev` revision before the proposed change. Local edits on a published tip must also preserve any savings from that tip. Missing or ambiguous history stops the promotion. The size report lists the revisions and the limit used for each export.

The checker reconstructs both installations from that revision's catalog, provider assets and exporters. It validates the revision's recorded source measures and ceilings. When using a legacy ledger, it verifies the legacy total when present. A missing, inconsistent or unreconstructable target blocks the comparison. Restore its verifiable inputs or have the maintainer independently review and establish a baseline on the trusted target. Candidate records supply no baseline. To roll back, restore the prior checker and its compatible ledger together from the last trusted revision. Check the restored policy against the intended integration tree before landing it. If later changes used space the earlier policy cannot accommodate, keep the trusted baseline and resolve the discrepancy before proceeding.

### Growth approval and input measurements

An installed-byte exception requires an explicit owner comment on the approving issue containing only `Skill-Size-Approval: #<issue> <target SHA before approval> <candidate tree SHA> <standalone|shared> +<bytes>`. Record each grant on an empty commit on the trusted target, appending the numeric GitHub comment ID to its trailer. Incorporate that commit. Run `node scripts/authenticate-skill-size-approvals.ts <candidate checkout>` from a trusted copy of the tooling in a separate online step. Pass the resulting private file from outside the checkout as `SKILL_SIZE_EVIDENCE` to the offline check. The trusted operator or workflow must control the evidence path and its contents. The offline checker validates the target, tree, suites, and exact increases against the trusted trailers. A revised candidate or target requires fresh evidence. Individual ceilings remain shrink-only under this policy.

The pilot's matched-task resource report uses final client usage once per task. It adds disjoint uncached, cache-read and cache-write input. In each cold and warm cell it requires every planned pair and at least five complete pairs. Shared median total input and elapsed time must each be at most 105% of standalone. The report includes coverage, exclusions, correctness, cache components, output and lookups. Missing or ambiguous usage leaves the resource benefit unverified. Activation also requires strictly fewer shared suite bytes and separate approval. Model runs require separate authorization.

## The reference pointer

Every skill with a `REFERENCE.md` ends on a pointer to it, and that pointer is **not a table of contents**. It states the **occasion** that sends an agent to the file — the step, the branch, the condition or the question — because the pointer's _wording_, not its target, decides whether the file is opened at the moment it was needed. A contents list leaves the agent to infer the occasion from a noun phrase, and the failure is silent: the file is present, correct, and unread.

- **Contents** — "Config keys, the merge modes, the `gh` recipes, the assessment checklist."
- **Occasion** — "Open it at step 3 for the assessment checklist and the two-bases problem, which is why a green check on the request as filed is not the evidence it looks like."

Naming what is inside stays useful; the occasion is what comes first, and what has to be there at all. Two rules keep that honest:

- **Reviewed, not tested — deliberately.** These pointers are hand-written and different per skill, so an assertion could only look for a word like "when", and _"read it when you need the reference"_ would pass it. That fakes completion, which is worse than the contents list it replaced. The mirrored blocks are pinned literally in [`test/isolation.test.ts`](../test/isolation.test.ts) because they are **generated**; a hand-written line is a review's to judge.
- **A pointer may never promise what the file no longer holds.** When material leaves — the rationale sections that moved to [`docs/99.adr/`](../docs/99.adr/) are the case — the pointer goes with it. A dangling promise costs more than a thin one: the agent opens the file and spends the whole read before finding the section gone.

## Branch files

A **branch file** is a recipe a given repo, by construction, never reads. Where a skill's material forks on a **single config value** — `update-deps` on the ecosystem step 1 detects, `issue` on `issue.tracker`, `implement-issue` / `review-issue` / `refine-issue` on `work.tracker` — each fork gets its own file in a directory named for the axis, and a repo opens exactly the ones it has:

```text
update-deps/ecosystems/{composer,cargo,go,container-images,github-actions,gitlab-ci}.md
issue/trackers/{github,gitlab,linear,local}.md
```

Three rules keep the shape honest:

- **`REFERENCE.md` keeps everything unconditional.** What every branch needs stays there; only what one branch reaches moves out. A branch that needs no file — Node in `update-deps`, which is the default path in `Range → command` — gets none rather than a stub.
- **Branch files are named from `SKILL.md`**, so they sit on level 1 beside `REFERENCE.md` rather than a hop behind it, and the two-levels rule above holds unchanged. Their pointer follows [the reference pointer](#the-reference-pointer) rule with the axis as its occasion: it states **the branch that reaches the file**, not what the file contains.
- **Nothing else links them.** `REFERENCE.md` and the branch files name each other in prose; only `SKILL.md` holds the links.

The axis has to be **decided before any deep file is opened** — one config value, or one detection step. A split by task or by topic is not this shape, and [ADR-0025](../docs/99.adr/0025-keep-the-work-loops-reference-whole.md) turned one down. [ADR-0076](../docs/99.adr/0076-keep-coordination-rules-in-a-second-file.md) allows exactly one such file, `COORDINATION.md` in the three work-loop units, for rules a direct run on one issue never needs.

## Evaluating a skill

Open [`review-issue` case 8](work/review-issue/evals/evals.json) and its [`review-fresh-ci` fixture](../evals/fixtures/review-fresh-ci/). The draft check starts green. The expected evidence is a new check observed pending and then passing on the reviewed head, followed by a verdict naming that head, then the accepted label.

From the repo root, with the [development toolchain](../CONTRIBUTING.md) available, run the fixture test for that sequence.

```bash
node --test --test-name-pattern='review-fresh-ci accepts only after' test/eval-fixtures.test.ts
```

The test stages a disposable Git repository and a fake forge. It checks that the poller reports `missing`, `pending`, then `green`, and that the grader accepts the verdict and label change that follow. The command runs offline. `pnpm evals:check` runs all offline fixture and runner tests, `pnpm evals:check review-issue 8` only the world of this case.

### Case files and installation

Keep each skill's prompts and expectations in `evals/evals.json`. Build runnable worlds in [`evals/fixtures/`](../evals/fixtures/), keep staged inputs in [`evals/trees/`](../evals/trees/), and use the stand-ins in [`evals/bin/`](../evals/bin/) to exercise state and record actions in isolation. [ADR-0046](../docs/99.adr/0046-keep-a-cases-world-outside-the-skill-folder.md) explains the boundary. Whole-folder installers and hand copies may include the prompt list. Keeping projects and workflows outside the skill prevents dependency bots and workspace tools from picking them up in consuming repos. The local linker and skill-creator packaging exclude `evals/` entirely.

### Fixture coverage at a revision

```bash
node scripts/eval-inventory.ts 158ef27
```

Pass any local Git commit, tag or branch. The command runs offline and prints the resolved commit, total skills, skills with fixtures, and case counts. Each tracked `SKILL.md` at the skill directory level counts once, including skills without evals. Each case counts once, including negative-routing cases and cases that share a fixture. A fixture makes a case runnable. A case with setup alone is setup-only. A case with neither is a decision case. The command exits nonzero with no totals if it cannot resolve the revision or read valid inventory inputs. These figures measure fixture coverage.

### Paired runs: `pnpm skills:eval`

`pnpm skills:eval pair`, `all`, `compare --execute` and `assess --execute` invoke real clients and models. These paid runs are optional and outside `pnpm verify`. Each one first checks the worlds of its cases and stops if a check fails. Comparison preflight without `--execute`, `regrade`, `report` and `blind` work offline. A comparison plan can add [A/A controls](../evals/README.md#measuring-variation-with-an-aa-control) to measure variation between independent runs of the current instructions. The control can run on its own or interleaved with a comparison. The report marks differences within the observed variation as inconclusive. See the [skill evaluation reference](../evals/README.md) for case fields, grading rules, isolation, paired-run commands and worked comparisons.

### Assessing an instruction removal

Use `pnpm skills:eval assess --plan <file>` to preflight one nominated removal against a clean source revision. The report names each standalone entry point, its routine and exceptional paths, the surviving guidance and the bytes saved. The assessment measures the removed instructions. The suite budget measures the complete installed payload.

The declaration and comparison plans specify the paths, checks and required evidence before any trial. For the two pilot declarations, the plan format and how to read the assessment, see [Assessing one removal](../evals/README.md#assessing-one-removal).
