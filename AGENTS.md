# AGENTS.md

This repo publishes [agent skills](https://agentskills.io/specification). Start with `skills/<category>/<name>/SKILL.md` and the [skill contract](skills/README.md). Read the files behind a rule before acting on it.

## Commands

| Command                           | When to run it                                                                                                                                                                                  |
| :-------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm verify`                     | Before **every push** and during independent review. It checks lint, formatting, generated files, installed size, types and the fast tests. `pnpm check` alone covers only lint and formatting. |
| `node --test test/<name>.test.ts` | Also run the affected slow files when changing a script. Find them in `test/run.ts`.                                                                                                            |
| `pnpm verify:full`                | Adds slow files. CI runs it after merging to `dev` and on PRs to `main`. Keep reviews on `pnpm verify`.                                                                                         |
| `pnpm skills:sync`                | After any skill edit. `pnpm skills:check` fails on drift. Use `pnpm skills:sync --standalone <new-directory>` to export bundled helpers.                                                        |
| `pnpm evals:check`                | Check fixtures offline, optionally with `<skill> [<case>]`. The eval harness runs separately.                                                                                                   |
| `pnpm skills:link`                | Expose local skills without evals in `~/.claude/skills/` and `~/.agents/skills/`. Reverse with `pnpm skills:unlink`.                                                                            |

## Generated files and limits

- **Never hand-edit generated files.** Edit the source and sync. Use skill frontmatter for the root README table, category READMEs, `.claude-plugin/plugin.json` skills and `skills.sh.json` groups. Edit marked calls for `dependencies.tsv`, `scripts/*-block.md` for mirrored guidance and the originals in `scripts/` for generated helpers and core files. Check `scripts/gen-skills.ts` and `test/isolation.test.ts` before editing a template.
- **For an isolated `pnpm verify`**, pass `--ref refs/remotes/origin/dev --ref refs/remotes/origin/main` to `verify-run.sh`. With the default skills configuration the snapshot has no Git history. The size check and promotion test need these refs.
- **Fetch and incorporate the target before verifying size.** Standalone and shared installations each pay for their growth against the trusted revision. Sync regenerates `scripts/skill-sizes.json`. Raising either budget requires a maintainer-approved issue naming the byte increase. Respect the counted 20,000-byte `SKILL.md` limit and [shrink-only ceilings](skills/README.md#size).
- **Never run `pnpm skills:eval` as a check.** [Paired runs](skills/README.md#paired-runs-pnpm-skillseval) spend real model tokens.
- **Test a distinct, realistic failure.** Explain what would escape existing tests. Never assert a skill contains a sentence. Justify more than about five eval cases per skill.

## Tooling traps

- **Use only the pnpm pinned in each `package.json`.** Put settings in its `pnpm-workspace.yaml`. pnpm ignores most non-registry settings in `.npmrc`. Respect `minimumReleaseAge` even when taze reports “up to date”. Use `taze -l` for exact `oxlint` and `oxfmt` pins. Never install `latest`.
- **Read the OpenCode pin from `scripts/toolchain-versions.json`.** Avoid duplicating it.
- **Keep TypeScript erasable.** Node strips types directly. Enums fail `pnpm typecheck`.
- **Keep both hooks enabled.** Lint-staged formats Markdown, JSON and YAML too. Commitlint checks Conventional Commits. Never pass `--no-verify`. Scope commits to the skill. Use `feat`, `fix` or a breaking change for user-visible changes so bumpthis includes them on `main`.

## CI traps

- **Target `dev`.** Require independent acceptance. The sole required check, `CI / Gate`, must pass on the ready PR’s reviewed head. CI tests the merge candidate. Missing, stale, cancelled or skipped results never pass. PR checks that skip drafts need a `ready_for_review` trigger.
- **Fix or revert a red `dev` before another merge.** [Workflows](.github/workflows/) run CodeQL on push and select conformance, OpenCode and evals by path. An unlisted test file exceeding the limit in `test/run.ts` fails CI. Try speeding it up before listing it as slow.

## Adding a skill

Follow [CONTRIBUTING.md](CONTRIBUTING.md). Sync before committing `feat(<name>): add skill`. Register new categories in `CATEGORIES` in `scripts/gen-skills.ts`.
