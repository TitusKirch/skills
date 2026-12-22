<div align="center">

# 🧩 skills

**Agent skills by Titus Kirch — installable via [skills.sh](https://skills.sh) in [Claude Code](https://code.claude.com/docs/en/overview), [Codex](https://github.com/openai/codex), [Cursor](https://cursor.com/docs), [OpenCode](https://opencode.ai) and friends**

[![skills.sh](https://skills.sh/b/TitusKirch/skills)](https://skills.sh/TitusKirch/skills)
[![Tests](https://github.com/TitusKirch/skills/actions/workflows/ci.yml/badge.svg?branch=dev)](https://github.com/TitusKirch/skills/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/TitusKirch/skills?style=flat-square&color=10b981)](LICENSE)

**[📚 Documentation](https://tituskirch-skills.duxt.page)**

</div>

---

```bash
npx skills add TitusKirch/skills        # npm
pnpm dlx skills add TitusKirch/skills   # pnpm
yarn dlx skills add TitusKirch/skills   # yarn
bunx skills add TitusKirch/skills       # bun
```

That's it. Every skill in this bundle is now discoverable inside your agent — no manifest editing, no symlink dance.

## 📦 Install & run

The `skills.sh` CLI is the path for users — the four package-manager forms are the hook above. Set `DISABLE_TELEMETRY=1` to opt out of its anonymous install-count telemetry.

Workflows with shared helpers require `tituskirch-core`. Use the dependency-aware setup installer for a selected workflow or the suite, or link the checkout for development. [Shared work helpers and standalone rollback](skills/README.md#shared-work-helpers)

Then describe the job in prose, optionally naming the skill:

```text
Use write-readme to draft a README for my new Laravel package.
```

Your agent picks the right one from the `description:` field in each `SKILL.md` — write that field tight and it routes correctly.

<details>
<summary><b>Two other install paths</b> — symlink locally, or copy a single skill by hand</summary>

### Symlink locally (recommended when developing on this repo)

```bash
git clone https://github.com/TitusKirch/skills.git
cd skills
pnpm install
pnpm skills:link        # symlinks every skill into ~/.claude/skills/ and ~/.agents/skills/
pnpm skills:links:check # reports drift in both local link destinations
pnpm skills:list        # lists every SKILL.md in the repo
pnpm skills:unlink      # removes only the symlinks pointing back into this repo
```

Both destinations, every run: `~/.claude/skills/` is the only user-scope path Claude Code reads, and `~/.agents/skills/` is the vendor-neutral one Codex, Cursor, OpenCode and Gemini CLI read — Codex reads nothing else this repo links to. `skills:unlink` clears both.

See [Check local skill discovery and selection](skills/local-link-trials.md) for the read-only comparison, refresh procedure, and optional fresh-session trials.

OpenCode reads both compatibility paths but requires a name to be unique across its discovery locations. Start OpenCode after linking with `OPENCODE_DISABLE_CLAUDE_CODE_SKILLS=1` so it reads this bundle only from `~/.agents/skills/`:

```bash
OPENCODE_DISABLE_CLAUDE_CODE_SKILLS=1 opencode
```

Restart your agent after linking (Claude Code: `/reload-plugins`; OpenCode: quit and relaunch). Because the skills live as symlinks, edits in the working copy are picked up live.

### Install a single skill by hand

Copy one skill folder into:

- **User scope** — `~/.claude/skills/<skill-name>/` (Claude Code) or `~/.agents/skills/<skill-name>/` (Codex, Cursor, OpenCode, Gemini CLI) — available in every project.
- **Project scope** — `.claude/skills/<skill-name>/` or `.agents/skills/<skill-name>/` — committed alongside the consuming project.

For a dependency-aware install plan or a read-only dependency check, use [the installation operations bundled with setup](https://tituskirch-skills.duxt.page/configure-and-check/tituskirch-skills-setup#recover-from-a-partial-upgrade).

</details>

<details>
<summary><b>OpenCode notes</b> — skill discovery and unattended queues</summary>

OpenCode loads skills through its native `skill` tool. Use a prose request or define a shortcut under `.opencode/commands/`. Installing a skill adds no slash command.

For an unattended queue, copy the [refinement](skills/work/refine-issue-queue/templates/opencode-agent.md), [implementation](skills/work/implement-issue-queue/templates/opencode-agent.md) or [review](skills/work/review-issue-queue/templates/opencode-agent.md) template to `.opencode/agents/<queue-name>.md`, then restart OpenCode. These agents deny questions. Check [worker permissions](docs/8.configure-and-check/1.tituskirch-skills-setup.md#worker-assignments) first. Run one drain with `TITUSKIRCH_SKILLS_UNATTENDED=1 opencode run --auto --agent review-issue-queue "Run the review queue once."`. Schedule later drains externally. OpenCode has no native `/loop` command.

</details>

## ✨ Features

- **🧩 Installable skills** — each folder under `skills/` ships a `SKILL.md` plus any templates, references and scripts it needs. Shared workflows also use `tituskirch-core`.
- **⚙️ Project settings** — start without a file. Commit only project decisions. The resolver uses [`jq`](https://jqlang.org/download/).
- **🔁 Independent review** — one agent implements and pushes, then a fresh reviewer checks the pushed revision. [Herdr Core](docs/8.configure-and-check/1.tituskirch-skills-setup.md#worker-assignments) runs delegated workers.
- **🛡️ Lint-clean by construction** — `oxlint` + `oxfmt` (markdown-first) gated by husky + commitlint + lint-staged. CI runs the same checks, plus a conformance check against the [Agent Skills spec](https://agentskills.io/specification).
- **📋 House-style enforced** — the [`write-readme`](skills/docs/write-readme/SKILL.md) skill prescribes the README layout, section emojis and badge palette so every kirchDev repo looks the same.
- **🚀 Release-please ready** — Conventional Commits drive automated versioning + CHANGELOG via release-please on `main`.

## 🧩 Available skills

<!-- skills:start -->
<!-- Generated by `pnpm skills:sync` — edit skill frontmatter, not this table. -->

### Repository & release

Commits, pull requests, releases, dependency updates and whole upkeep passes — each driven by the repo's own conventions.

| Skill                                                                             | Description                                                                                                                                                      |
| :-------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`address-review`](skills/repo/address-review/SKILL.md)                           | Works through the unresolved review comments on your own pull request (GitLab, a merge request) — a fix, a reply or a suggestion per thread, after confirmation. |
| [`atomic-commit`](skills/repo/atomic-commit/SKILL.md)                             | Commits session work as atomic Conventional Commits (or just plans).                                                                                             |
| [`create-verification-skill`](skills/repo/create-verification-skill/SKILL.md)     | Validate user journeys and save them in a project-local verification skill.                                                                                      |
| [`explain-why`](skills/repo/explain-why/SKILL.md)                                 | Traces why a repository decision was made and which constraints still apply, with citations.                                                                     |
| [`maintain-repo`](skills/repo/maintain-repo/SKILL.md)                             | Reports GitHub alerts and runs upkeep in order, checking each change before committing.                                                                          |
| [`maintain-verification-skill`](skills/repo/maintain-verification-skill/SKILL.md) | Audit project verification journeys for drift and repair confirmed stale guidance.                                                                               |
| [`merge-deps`](skills/repo/merge-deps/SKILL.md)                                   | Triages a repo's open dependency-bot requests, verifying each on its own branch before merging.                                                                  |
| [`modernize-pr`](skills/repo/modernize-pr/SKILL.md)                               | Reassesses an open pull request against today's base and updates an eligible head only with explicit approval.                                                   |
| [`optimize`](skills/repo/optimize/SKILL.md)                                       | Pursues measurable engineering goals through controlled experiments and evidence-based stopping.                                                                 |
| [`optimize-ci`](skills/repo/optimize-ci/SKILL.md)                                 | Investigates slow CI and works toward a time target with measured experiments and coverage checks.                                                               |
| [`prevent-regressions`](skills/repo/prevent-regressions/SKILL.md)                 | Traces recurring failures to a shared cause and proves the smallest safeguard that prevents them.                                                                |
| [`prune-branches`](skills/repo/prune-branches/SKILL.md)                           | Reports stale branches and worktrees with merge evidence, then cleans up confirmed entries.                                                                      |
| [`prune-comments`](skills/repo/prune-comments/SKILL.md)                           | Reports comments that only restate the code, and removes them after confirmation.                                                                                |
| [`pull-request`](skills/repo/pull-request/SKILL.md)                               | Opens a pull request (GitLab, a merge request) from the current branch; with a verified repository destination.                                                  |
| [`release`](skills/repo/release/SKILL.md)                                         | Ships managed GitHub releases with release-please, release-me or bumpthis.                                                                                       |
| [`review-external-pr`](skills/repo/review-external-pr/SKILL.md)                   | Reviews a contributor's pull request read-only first, and runs its checks only on a head that passed and was cleared for testing.                                |
| [`sync-manifest-links`](skills/repo/sync-manifest-links/SKILL.md)                 | Keeps package manifest links current across workspaces.                                                                                                          |
| [`sync-template`](skills/repo/sync-template/SKILL.md)                             | Carries scaffold template changes into a repo generated from it — git merges, the skill judges apply, skip or keep per change.                                   |
| [`triage-security`](skills/repo/triage-security/SKILL.md)                         | Groups existing GitHub alerts and reports coverage, prior work and next steps.                                                                                   |
| [`unslop`](skills/repo/unslop/SKILL.md)                                           | Find newly introduced duplication and low-value prose in the current diff.                                                                                       |
| [`update-deps`](skills/repo/update-deps/SKILL.md)                                 | Updates dependencies, Java builds and project-local skills across mixed monorepos, honouring gates and pins.                                                     |
| [`verify-behavior`](skills/repo/verify-behavior/SKILL.md)                         | Verify a user-visible claim on a specific revision, environment or artifact.                                                                                     |
| [`write-devcontainer`](skills/repo/write-devcontainer/SKILL.md)                   | Scaffolds or reconciles a least-privilege `.devcontainer/` for a Node/pnpm repo — exact pins, the worker and forge CLIs, the gate probed inside it.              |

### Tracked work

Issues, the two AI work loops (implement and review), handing work between sessions, and summarising one.

| Skill                                                                 | Description                                                                                                                                               |
| :-------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`decide`](skills/work/decide/SKILL.md)                               | Asks named decisions in dependency order while letting independent work continue.                                                                         |
| [`handoff`](skills/work/handoff/SKILL.md)                             | Hands off in-progress work to another agent or session via a committed handoff document.                                                                  |
| [`implement-issue`](skills/work/implement-issue/SKILL.md)             | Implements one tracked issue and pushes it for AI review — claim, implement, verify, push, hand off.                                                      |
| [`implement-issue-queue`](skills/work/implement-issue-queue/SKILL.md) | Drains the approved/changes-requested queue — implements each issue to a pushed, reviewable state.                                                        |
| [`issue`](skills/work/issue/SKILL.md)                                 | Creates/updates/searches issues across GitHub (gh), GitLab (glab), Linear (MCP) or local files, tracker chosen by config.                                 |
| [`refine-issue`](skills/work/refine-issue/SKILL.md)                   | Takes one filed issue to the point a human can approve it for the AI loop — finds the open decisions and closes them.                                     |
| [`refine-issue-queue`](skills/work/refine-issue-queue/SKILL.md)       | Drains the refinement queue — refines each new issue with a fresh agent and leaves its brief awaiting your approval.                                      |
| [`report-loop`](skills/work/report-loop/SKILL.md)                     | Reports AI work-loop issues, rounds, verdicts, escalations, recurring findings, elapsed time, and token usage per accepted issue as shareable aggregates. |
| [`review-issue`](skills/work/review-issue/SKILL.md)                   | Reviews one issue's pushed work as an independent agent — verdict routes to accepted, changes, escalated, or blocked.                                     |
| [`review-issue-queue`](skills/work/review-issue-queue/SKILL.md)       | Drains the awaiting-review queue — reviews each pushed issue with a fresh agent, routing to accepted/changes/escalated.                                   |
| [`solve-problem`](skills/work/solve-problem/SKILL.md)                 | Explore alternatives, execute a plan and verify the whole outcome.                                                                                        |
| [`supervise-repo`](skills/work/supervise-repo/SKILL.md)               | Runs the work queues, any authorized dev delivery and due upkeep.                                                                                         |
| [`supervise-workspace`](skills/work/supervise-workspace/SKILL.md)     | Gives selected repositories one turn each, then resumes unfinished work in order.                                                                         |
| [`tldr`](skills/work/tldr/SKILL.md)                                   | Summarises the last answer, the task just finished, or the whole session into a fixed section order.                                                      |
| [`triage-inbox`](skills/work/triage-inbox/SKILL.md)                   | Assesses every new issue — a TL;DR, a proposed classification, duplicate and already-solved checks — as one marked, advisory comment.                     |

### Docs & READMEs

Generate and maintain project documentation, READMEs, agent instructions and terminal demos in the house style.

| Skill                                                                       | Description                                                                                                    |
| :-------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------- |
| [`build-brand`](skills/docs/build-brand/SKILL.md)                           | Builds wordmark SVGs and a favicon from brand.json.                                                            |
| [`compact-readme`](skills/docs/compact-readme/SKILL.md)                     | Slims down an existing overstuffed README without losing information.                                          |
| [`design-brand`](skills/docs/design-brand/SKILL.md)                         | Explores and previews text wordmarks and favicons for a human to choose.                                       |
| [`prune-adrs`](skills/docs/prune-adrs/SKILL.md)                             | Migrates an overgrown or foreign decision log onto write-adr's rules, rewriting every reference by script.     |
| [`record-demo`](skills/docs/record-demo/SKILL.md)                           | Creates and maintains reproducible README or docs terminal-demo GIFs from VHS tapes.                           |
| [`write-adr`](skills/docs/write-adr/SKILL.md)                               | Writes and supersedes architecture decision records in docs/99.adr/ — short, rare, append-only.                |
| [`write-agent-instructions`](skills/docs/write-agent-instructions/SKILL.md) | Writes, migrates and cuts AGENTS.md down to the standing rules an agent cannot read from the repo — no TODOs.  |
| [`write-contributing`](skills/docs/write-contributing/SKILL.md)             | Writes and reconciles CONTRIBUTING.md in the house style, deriving every repo fact from the file that owns it. |
| [`write-docs`](skills/docs/write-docs/SKILL.md)                             | Writes feature pages, scaffolds docs trees and reconciles their structure in the TitusKirch docs format.       |
| [`write-readme`](skills/docs/write-readme/SKILL.md)                         | Generates project READMEs in the kirchDev house style.                                                         |

### Meta

Configure the skills themselves, per repo.

| Skill                                                                     | Description                                                                                                                              |
| :------------------------------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------- |
| [`report-skill-friction`](skills/meta/report-skill-friction/SKILL.md)     | Turns the friction skills caused in a session into anonymised improvement proposals, routed by each skill's origin.                      |
| [`tituskirch-skills-setup`](skills/meta/tituskirch-skills-setup/SKILL.md) | Sets up the TitusKirch skills, reconciles shared config, and guides upgrades and recovery.                                               |
| [`validate-skills`](skills/meta/validate-skills/SKILL.md)                 | Validates skills against the Agent Skills spec via skills-ref, separating spec violations, client extensions and house-style deviations. |

<!-- skills:end -->

### Maintained elsewhere

For a repo's `.gitignore`, use the `gitignore-sync` skill once installed. It ships with the gitignore-sync CLI and replaces the former `write-gitignore`. To review a compatible release before installing, ask `tituskirch-skills-setup` about gitignore-sync. [Product installation guide](https://github.com/kirchDev/gitignore-sync/blob/v0.13.0/docs/3.manage/4.use-a-coding-agent.md)

## 🧪 What is verified, per client

Four questions, answered separately, because a yes to one says nothing about the next: what was **shipped**, what the client **loaded**, which skill the model **chose**, and what it then **did**.

<details>
<summary><b>Per-client table</b> — which probe covers what, and what a skipped probe means</summary>

| Client      | Shipped                                                | Loaded                                                                                                | Chosen / did                |
| :---------- | :----------------------------------------------------- | :---------------------------------------------------------------------------------------------------- | :-------------------------- |
| OpenCode    | `test/install.test.ts` (with the `skills` CLI on PATH) | `test/opencode-compatibility.test.ts`, at the pinned version, CI and local                            | not measured — see `evals/` |
| Codex       | as above                                               | policy rules via `test/policy-parity.test.ts` (with `codex` on PATH)                                  | not measured — see `evals/` |
| Claude Code | as above; `.claude-plugin/plugin.json` validates       | plugin manifest via `claude plugin validate` in `test/plugin-version.test.ts` (with `claude` on PATH) | not measured — see `evals/` |
| Cursor      | as above                                               | documented support only, not checked                                                                  | not measured                |

A probe that needs a CLI the machine does not have is **skipped and says so** — never counted as a pass. Model choice and behaviour are measured per skill by the `evals/` cases ([Evaluating a skill](skills/README.md#evaluating-a-skill)), not by any test here.

</details>

## ⚙️ Configuration

A fresh checkout defaults to English and a worktree per issue. No file and `{}` behave identically. To share project decisions, commit one root file named `.tituskirch-skills.json`, `.tituskirch-skills.yaml` or `.tituskirch-skills.yml`. For German issues with English commits and pull requests into `dev`, commit these two settings.

```json
{
  "issue": { "language": "de" },
  "pr": { "base": "dev" }
}
```

For German output across skills, set the shared language instead. This example also pins the check command and enables editor completion.

```json
{
  "$schema": "https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json",
  "language": "de",
  "verify": "pnpm verify",
  "pr": { "base": "dev" }
}
```

Use `issue.tracker` for issue creation and work, with `work.tracker` reserved for a separate queue. The resolver reads committed choices first, then unambiguous project evidence and defaults. Detection grants no permission to run checks or publish.

Use [`tituskirch-skills-setup`](skills/meta/tituskirch-skills-setup/SKILL.md) for onboarding and [migration or rollback](docs/8.configure-and-check/1.tituskirch-skills-setup.md#migrate-to-one-project-file). Upgrade consumers and core together. [`tituskirch-skills.schema.json`](tituskirch-skills.schema.json) defines the supported settings. [Shared config](skills/README.md#shared-config) lists which skills read each setting.

## 🔁 The AI work loop

[`implement-issue`](skills/work/implement-issue/SKILL.md) and its queue claim, build, verify and push. [`review-issue`](skills/work/review-issue/SKILL.md) and its queue judge the pushed result independently. The source issue tracks the handoff.

```text
ai: approved → ai: implementing → ai: awaiting review → ai: accepted
                  ↑                  ↓
          ai: changes requested ←────┘
```

An authorized approval covers the issue's implementation push and handoff for that scope, revision and destination. Use `TITUSKIRCH_SKILLS_UNATTENDED=1` per invocation to skip prompts. CI and unattended mode grant no permissions. Delegation within an authorized task covers verified included use through `hc`. Paid or unknown billing needs explicit approval. In-session work needs no Herdr. See [Run the AI work loop](docs/2.ai-work-loop/1.run-the-ai-work-loop.md) for lifecycle states and recovery.

For several repositories, open their parent folder and ask [`supervise-workspace`](docs/2.ai-work-loop/8.supervise-workspace.md) to show the full plan. Confirm once to give each selected repository a turn and get one private report. This workflow requires `supervise-repo`, the local Forgemap skill and CLI, and Herdr Core.

## ➕ Adding a new skill

Drop a `skills/<category>/<name>/SKILL.md`, run `pnpm skills:sync` — it regenerates **every** derived artifact from your frontmatter, from the table above and the category `README.md` to [`.claude-plugin/plugin.json`](.claude-plugin/plugin.json), [`skills.sh.json`](skills.sh.json)'s groupings and the shared blocks mirrored into each skill. Hand-editing any of them is pointless: `pnpm skills:check` fails the gate on drift.

Then commit as `feat(<name>): add skill`. The frontmatter contract is in [`skills/README.md`](skills/README.md); what spans more than one skill lives in [`docs/`](docs/index.md).

## 💡 Inspiration

The local `pnpm skills:link` / `:list` / `:unlink` scripts are modelled on [mattpocock/skills](https://github.com/mattpocock/skills).

## 🤝 Contributing

PRs welcome — branch off `dev` and target `dev`. Conventional Commits required (enforced via commitlint). Husky runs `oxlint` + `oxfmt` on `git commit` — primarily on markdown, since that's what skills are made of.

> [!TIP]
> Run `pnpm verify` before pushing. It is the gate — lint, format, artifact drift, types and tests — and takes seconds. The slow tests run on `dev` after the merge (`pnpm verify:full`).

The full workflow is in [`CONTRIBUTING.md`](CONTRIBUTING.md), the disclosure process in [`SECURITY.md`](SECURITY.md), and why things are shaped the way they are in [`docs/99.adr/`](docs/99.adr/index.md).

## 🎨 Assets & Branding

The [wordmark](docs/_assets/brand/wordmark.svg) pairs an [AI-generated image mark](docs/_assets/brand/mark.svg) (placeholder artwork) with lettering set in Geist. See the [Branding page](https://tituskirch-skills.duxt.page/main/contributing/branding) for details.

## 🛣️ Versioning

[Semantic Versioning](https://semver.org/) via [release-please](https://github.com/googleapis/release-please) — see [CHANGELOG.md](CHANGELOG.md).

## 📄 License

[MIT](LICENSE) © [Titus Kirch](https://github.com/TitusKirch/) / [IT-Dienstleistungen Titus Kirch](https://kirch.dev)
