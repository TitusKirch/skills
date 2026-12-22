# AGENTS.md

This repo publishes reusable [agent skills](https://agentskills.io/specification) for Claude Code, Codex, Cursor, OpenCode and friends. Each skill is self-contained at `skills/<category>/<skill>/` (`repo/`, `work/`, `docs/`, `meta/`): a `SKILL.md` plus optional assets. Layout and frontmatter contract: [`skills/README.md`](skills/README.md).

Runtime sources for the shared core are `scripts/resolve-config.sh`, `scripts/work-loop.sh`, `scripts/worklock.sh` and `scripts/verify-run.sh`. The default carriers use `scripts/shared-helper-entry.sh` and `scripts/check-dependencies.sh` through generated copies. The resolver is still mirrored into other config consumers. `pnpm skills:sync --standalone <new-directory>` generates bundled copies for rollback. Edit sources and run `pnpm skills:sync` to regenerate the core and its consumers.

Other shipped runtime files are `scripts/worker-guard.py` (mirrored into delegation consumers), `scripts/brand.py` (mirrored into `build-brand` and `design-brand`), `prune-adrs`' `templates/rewrite-adr-refs.sh`, `maintain-repo`'s `templates/schedule.sh`, `triage-security`'s `templates/alerts.py`, `tituskirch-skills-setup`'s `templates/convert-config.sh`, `templates/config-schema.jq`, `templates/migrate.py`, `templates/project-store.py` and `templates/installation.py`, `supervise-repo`'s `templates/visit.py`, `supervise-workspace`'s `templates/workspace.py`, and `write-docs`' `templates/lint-prose.py`. Skill quality is measured by each skill's `evals/` ([Evaluating a skill](skills/README.md#evaluating-a-skill)).

Files named here are the source of truth — read them, don't trust a summary.

## Commands

`package.json` has the full list. The ones that need saying:

| Command                   | Note                                                                                                                                                                             |
| :------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm verify`             | The gate, in seconds. CI runs it on the merge candidate.                                                                                                                         |
| `pnpm verify:full`        | Adds the files listed as slow in `test/run.ts`. CI runs it on `dev` after the merge and on PRs to `main`.                                                                        |
| `pnpm evals:check`        | The eval harness without a model, optionally for one `<skill> [<case>]`. Outside `verify`.                                                                                       |
| `pnpm check` / `:fix`     | Lint + format only — part of the gate, not the gate.                                                                                                                             |
| `pnpm skills:sync`        | Regenerates every derived artifact. **Run after touching any skill**; `pnpm skills:check` fails on drift.                                                                        |
| `pnpm typecheck`          | `tsc --noEmit` with `erasableSyntaxOnly` — an enum fails here.                                                                                                                   |
| `pnpm skills:link`        | Symlinks every skill into `~/.claude/skills/` and `~/.agents/skills/` for live testing, `evals/` left out. `pnpm skills:unlink` reverses it.                                     |
| `pnpm skills:eval`        | Paired runs against a **real client and model** ([Evaluating a skill](skills/README.md#paired-runs-pnpm-skillseval)) — spends tokens, outside `verify`; never run it as a check. |
| `pnpm skills:conformance` | `skills-ref` spec check in Docker — outside `verify`, its own workflow.                                                                                                          |
| `pnpm containers:audit`   | Optional Docker + Trivy image scan — exit 0 clean, 1 advisories, 2 could not run.                                                                                                |

Run `pnpm verify` before every push. If you changed a script, also run its own slow test files (`node --test test/<name>.test.ts`). A review runs `pnpm verify` too, never `verify:full`, and reads `CI / Gate` for the exact head.

Independent review precedes acceptance. A ready PR needs a green `CI / Gate` for its reviewed head. A stale, canceled, skipped or missing run cannot count as a pass.

If a run on `dev` fails after a merge, fix or revert before anything else lands.

**A new test or eval case must answer:** which realistic failure gets through without it, and why does no other test catch it? Never assert that a skill contains a sentence. About five eval cases per skill, more only with a reason.

**Never hand-edit a generated artifact:** the root `README.md` skills table, each `skills/<category>/README.md`, `.claude-plugin/plugin.json`, `skills.sh.json`'s groupings, every mirrored block (`<skills-config>`, `<skills-authority>`, `<skills-verify>`, `<skills-worklock>`, `<skills-plan>`, `<skills-tldr>`, `<skills-forge>`, `<skills-decision>`, `<skills-result>`), every `dependencies.tsv`, and every `templates/check-dependencies.sh` / `templates/resolve-config.sh` / `templates/worklock.sh` / `templates/verify-run.sh` / `templates/work-loop.sh` / `templates/brand.py`. Edit the source — `scripts/*-block.md`, the marked skill call site, `scripts/check-dependencies.sh`, `scripts/resolve-config.sh`, `scripts/worklock.sh`, `scripts/verify-run.sh`, `scripts/work-loop.sh`, `scripts/brand.py`, or the skill's frontmatter — then sync. Which skills carry which block is pinned in `test/isolation.test.ts`; a new category needs an entry in `CATEGORIES` in `scripts/gen-skills.ts`.

## Skill size

`scripts/skill-sizes.json` records generated source measurements. `pnpm skills:check` compares standalone and shared installed bytes against the corresponding payloads reconstructed from the trusted integration revision. Fetch and incorporate the intended target before verifying. Run `pnpm skills:sync` to refresh measurements. **Increasing either suite's budget requires a maintainer-approved issue naming the increase in bytes.** The 20,000-byte counted `SKILL.md` limit and shrink-only ceilings still apply. See [Size](skills/README.md#size) for target selection and approval evidence.

## Tooling traps

- **pnpm only** — `packageManager` in `package.json` pins it; every pnpm setting lives in `pnpm-workspace.yaml` — an `.npmrc` setting other than auth/registry is silently ignored.
- **A release-age gate** (`minimumReleaseAge`) withholds fresh releases, and `taze` reports them as "up to date". `oxlint`/`oxfmt` are pinned exactly and need `taze … -l`; never `latest`.
- **oxfmt formats Markdown, JSON and YAML too.**
- **`scripts/toolchain-versions.json` owns the OpenCode pin**; read it, don't copy the literal.
- **Hooks run lint-staged and commitlint** — never `--no-verify`. Conventional Commits, scoped by skill name (`feat(write-readme): …`).
- **release-please releases from `main`; only `feat`/`fix`/breaking reach the changelog.** A user-visible change typed `chore` or `refactor` is silently dropped.

## CI traps

`.github/workflows/` is authoritative.

- **`CI / Gate` is the only required check on PRs to `dev`.** `verify:full`, CodeQL, conformance, OpenCode and the eval harness run on `dev` after the merge. Conformance, OpenCode and evals only run when their `paths:` match.
- **An unlisted test file over the limit in `test/run.ts` fails CI.** Make it faster before listing it as slow.
- **PR workflows skip drafts on the job**, so a draft reports `skipping` rows, not an empty list — a `skipping` row is never a pass. Each needs `ready_for_review` in its trigger `types`, or un-drafting runs nothing.

## Adding a skill

Create `skills/<category>/<name>/SKILL.md`, run `pnpm skills:sync`, commit as `feat(<name>): add skill`. Full workflow: [`CONTRIBUTING.md`](CONTRIBUTING.md).
