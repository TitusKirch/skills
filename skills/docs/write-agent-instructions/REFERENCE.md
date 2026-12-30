# write-agent-instructions — reference

## Section catalogue

Follow the [house order](SKILL.md#structure--the-house-order).

- **Title + orientation.** After `# AGENTS.md`, give purpose, unit of work and a relative link to the layout owner in one to three sentences. Skip the architecture tour, tree and stack list.
- **Commands.** Start with the gate. Include only commands needing a note about order, side effects or how to run one test file. Avoid script inventories and notes repeating command names.
- **Never.** Give actionable reasons for real risks such as editing generated files (name the source), bypassing hooks or touching restricted paths.
- **Traps.** Cover silently ignored settings, partial triggers and misleading success. Keep open bugs in the tracker. State necessary workarounds as current rules without deadlines, e.g. “Run `pnpm codegen` twice. The first pass only writes the manifest.”
- **Where it is decided.** One relative link per owning document. Omit summaries.

## Derivation table

Read owners in order. Apply [What earns a line](SKILL.md#what-earns-a-line).

- **Gate command.** Root `verify` → manifest script named `verify`, `check` or `test` → CI command → ask. Require a declared target. Use its name and a supported call, never a script body.
- **Package manager.** Committed lockfile → `packageManager` pin. A `package.json` alone proves no manager.
- **Commands needing notes.** Inspect manifest scripts, `Makefile`, `justfile` and `composer.json` for hidden effects. Verify flags, especially single-test filters, against the runner config and test script.
- **Generated files.** Generator and outputs → `linguist-generated` in `.gitattributes` → “do not edit” header. Appearance proves nothing.
- **Base.** Only explicit `pr.base`. Never assume `main` or the current branch.
- **Commit convention.** Commitlint config → its hook → last ~50 subjects. Never assume Conventional Commits.
- **Hooks.** Check `.husky/` and lint-staged → other hook manager config. Require installation.
- **CI.** Read this repo's workflow triggers, path filters, draft conditions and required checks.
- **Runtime floor.** `engines` → `.nvmrc` / `.tool-versions` / `mise.toml` → CI matrix. Ignore local versions. Mention only where mistakes fail oddly.

Use explicit committed settings first. Verify detected suggestions, report conflicts and settle material ambiguity before documenting commands. Detection grants no execution authority.

Derive these parts of the gate row independently.

1. Spell the command as its owner runs it ([recipes](#recipes)).
2. Read the script body or target and adjacent CI jobs for coverage. Label a tests-only fallback partial. Name extra CI checks and what they do, e.g. “CI also runs `make verify` for lint and build.”
3. Specify timing only where backed by a hook, contributor guide, required check or equivalent evidence. Never infer a pre-push rule from coverage alone.

### Enforcement evidence

For broad cuts and reconciliations cite each rule's source, owner, invocation, trigger, paths, contexts and failure condition. Reuse effective checks. Flag gaps and conflicts. Keep rules until fully enforced and leave judgment calls in guidance. Suggest tests, types or lint only in the report.

For project boundaries, require a standing rule beyond usage patterns. Prefer one owner or API that prevents bypass. Show which callers fail for what access, the diagnostic naming the supported API and passing cases for the owner and API callers.

- Drop drift rules if `make verify` always runs `scripts/check-generated.sh` and fails on `api/generated.ts` differing from `api/schema.ts`. Keep repairs and overwrite warnings.
- Keep pre-push verification on `dev`. CI on push runs too late. Suggest a local blocking hook.
- Content checks miss filenames. Keep naming rules and suggest lint for new `db/migrations/*.sql` missing `YYYYMMDD_`.
- Schema diffs flag breaking changes. The API owner decides acceptability.

### Comment policy

Use explicit maintainer direction or positive repo evidence, such as a documented convention. Cite the source in the plan. Sparse comments prove no policy. Match the requested or evidenced scope.

Example repo-wide preview

> **Skip comments that repeat the code.** Express internal constraints through names, types or tests where practical. Keep reasons the code cannot convey, such as an external workaround. Preserve required public docs, directives, legal text and project metadata such as version annotations beside workflow pins.

### Recipes

All reads. Nothing here writes.

```sh
# instruction-inventory:begin
# Every instruction file of any client, root and nested: three listings, then what changed.
# Each is a single git call, which this skill may run without asking, and covers the
# whole repo from any directory in it; paths count from the root.

# Tracked. The mode comes first: 120000 is a link — a pointer to wherever
# `readlink <path>` says, not a copy.
git ls-files --full-name --cached --stage -- ':(top,glob)**/AGENTS.md' ':(top,glob)**/AGENT.md' ':(top,glob)**/AGENTS.override.md' \
  ':(top,glob)**/CLAUDE.md' ':(top,glob)**/CLAUDE.local.md' ':(top,glob)**/GEMINI.md' \
  ':(top).github/copilot-instructions.md' ':(top,glob).github/instructions/**' \
  ':(top,glob)**/.cursorrules' ':(top,glob)**/.cursor/rules/**' ':(top,glob)**/.claude/rules/**' \
  ':(top,glob)**/.windsurfrules' ':(top,glob)**/.windsurf/rules/**' \
  ':(top,glob)**/.clinerules' ':(top,glob)**/.clinerules/**' ':(top,glob)**/.rules'

# In no commit and not ignored. Git cannot bring these back.
git ls-files --full-name --others --exclude-standard -- ':(top,glob)**/AGENTS.md' ':(top,glob)**/AGENT.md' ':(top,glob)**/AGENTS.override.md' \
  ':(top,glob)**/CLAUDE.md' ':(top,glob)**/CLAUDE.local.md' ':(top,glob)**/GEMINI.md' \
  ':(top).github/copilot-instructions.md' ':(top,glob).github/instructions/**' \
  ':(top,glob)**/.cursorrules' ':(top,glob)**/.cursor/rules/**' ':(top,glob)**/.claude/rules/**' \
  ':(top,glob)**/.windsurfrules' ':(top,glob)**/.windsurf/rules/**' \
  ':(top,glob)**/.clinerules' ':(top,glob)**/.clinerules/**' ':(top,glob)**/.rules'

# Ignored: local by intent, and as unrecoverable.
git ls-files --full-name --others --ignored --exclude-standard -- ':(top,glob)**/AGENTS.md' ':(top,glob)**/AGENT.md' ':(top,glob)**/AGENTS.override.md' \
  ':(top,glob)**/CLAUDE.md' ':(top,glob)**/CLAUDE.local.md' ':(top,glob)**/GEMINI.md' \
  ':(top).github/copilot-instructions.md' ':(top,glob).github/instructions/**' \
  ':(top,glob)**/.cursorrules' ':(top,glob)**/.cursor/rules/**' ':(top,glob)**/.claude/rules/**' \
  ':(top,glob)**/.windsurfrules' ':(top,glob)**/.windsurf/rules/**' \
  ':(top,glob)**/.clinerules' ':(top,glob)**/.clinerules/**' ':(top,glob)**/.rules'

# A tracked file named here holds text no commit has — with an `A`, all of it.
git status --porcelain --untracked-files=no
# instruction-inventory:end

# The budget is measured, before and after — and BEFORE the file exists, from the text
# itself. Nothing is written to measure it.
wc -w AGENTS.md
wc -w <<'DRAFT'
…the planned file, as the plan shows it…
DRAFT

# Gate command — the root key, then a declared script, run by its own manifest's manager.
# Take the script's KEY; never take its VALUE. Empty: the table's next fallback.
verify=$(printf '%s' "$resolved" | jq -er '.verify // empty' 2>/dev/null) || verify=
declares() { jq -e --arg k "$2" '.scripts | has($k)' "$1" >/dev/null 2>&1; }
for key in verify check test; do
  [ -z "$verify" ] || break
  if [ -n "$pm" ] && declares package.json "$key"; then verify="$pm run $key"
  elif declares composer.json "$key"; then verify="composer run $key"; fi
done

# status-scan:begin
# A search aid for "What never goes in": the wording of that table, and nothing more.
grep -n -i -w -E 'todo|fixme|xxx|wip|tbd' AGENTS.md
grep -n -i -E 'not (yet )?(final|finished|done|stable|ready)|work in progress|early stage|experimental|(may|might|will|subject to) change|for now|(is|are|being) migrat|coming soon|next steps|roadmap|planned|recently|\[ \]|noch nicht (final|fertig|stabil|abgeschlossen)|vorläufig|geplant|in arbeit|demnächst|experimentell|frühes stadium|kann sich (noch )?ändern|wird (gerade |derzeit )?migriert|kürzlich' AGENTS.md
# status-scan:end
```

Check every ancestor above the repo for `CLAUDE.md`, `.claude/CLAUDE.md` and `CLAUDE.local.md`. These affect Claude Code loading. Never remove them.

Set `$pm` from the lockfile (`pnpm-lock.yaml` → pnpm, `package-lock.json` → npm, `bun.lock` → bun, `yarn.lock` → yarn), else the `packageManager` or `engines.packageManager` pin. Match each manifest and working directory.

- `package.json` — `<pm> run <key>`, shortened to `<pm> <key>` only where workflows do so.
- `composer.json` — `composer <key>`. Use `make <target>` for Makefiles and `just <recipe>` for justfiles.
- Cargo has no scripts. Use subcommands such as `cargo test --locked` or `cargo clippy`. `cargo run test` runs a binary.

The optional scan has false positives and misses status notes. Read every hit in context and the whole file even without hits. Measure the result.

Without `jq`, use `Read` for the same manifest values. Stop only if a [config file](#config) exists.

### Finding traps

Check hooks and lint-staged for rewrites, workflows for conditional or required jobs, generators for overwritten files and follow-up commands, and tool configuration for strict flags, release ages and exact pins. Check test prerequisites (services, files, variables), including omissions that silently pass. Inspect release configuration for changelog commit types and source branches.

Give the effect and remedy. For example, “Put pnpm settings in `pnpm-workspace.yaml`. Most non-registry settings in `.npmrc` are ignored.” The lockfile already identifies pnpm.

## Cut rules

- **Read the whole file.** Classify each statement in context.
- **`drop: owned` requires proof of a duplicate.** Name the opened owner and explain which words it fully covers. For enforcement, prove equivalent [coverage](#enforcement-evidence). Keep useful exceptions, repair steps and warnings that prevent a costly mistake before a check runs. In reconcile, report suggested cuts to authored prose.
- **When cutting or migrating a comment policy**, keep each qualifying clause once. If CI already forbids comments that echo types, omit that duplicate after checking the rule. Keep the uncovered instruction to retain version annotations on pinned workflow references.
- **Tighten wording.** Preserve every command, path, number, condition, exception, prohibition and reason. Compare before showing.
- Keep and flag suspect wording and reasons for reconcile.
- **Hold** doubtful statements and sole copies. Name the prospective owner and field. Keep until the owner carries them or the user approves removal. Leave manifest edits to the user.
- **An open item hiding a rule keeps the rule.** "- [ ] until the upload test is fixed, run `pnpm test --retry=2`" leaves as an open item and stays as a trap: "Run `pnpm test --retry=2` — the upload test is flaky."
- **Order the plan by what leaves**: statements from [What never goes in](SKILL.md#what-never-goes-in) first, then the duplicates, then the tightened pairs, then what is held.
- **The file's language stays.** A cut never translates ([config](#config)).
- **A cut is finished when a second run finds nothing** — not when the budget is met. A file of real rules over the budget is reported with what earns the length, and left.

## Which files fold

Decide separately what happens to each file's rules and how each client will load them.

**Check ownership first.** Use the [inventory](#recipes) for tracked, modified, untracked, ignored and staged-only files, link targets and ancestors. Index-only files have no committed copy. Hold and ask about uncommitted changes or uncertain ownership (including external link targets) before replacement or deletion.

**Fold** by classifying every statement under [What earns a line](SKILL.md#what-earns-a-line) and [What never goes in](SKILL.md#what-never-goes-in). Exclude secrets and personal material even from requested imports. Before deletion account for each statement in the plan as kept, held or dropped with a reason.

**Prove loading before deletion.** Establish clients, versions and surfaces in use from the request, committed settings (including Claude's _Project instructions_) or the user's answer. [Client capabilities](#clients) alone cannot establish usage. Let `rm` request permission for cleared deletions. Leave it unstaged.

For tracked repo-wide files, check the exceptions below first. Otherwise fold the rules.

- **`CLAUDE.md` and `.claude/CLAUDE.md`.** Delete only if all Claude Code sessions in use read `AGENTS.md` independently and hooks still work. Otherwise keep [one pointer](#the-pointer-that-may-stay).
- **`.github/copilot-instructions.md`.** Delete only if every Copilot surface in use reads `AGENTS.md`. Keep for chat on github.com or in JetBrains, Visual Studio, Xcode or Eclipse.
- **`GEMINI.md`.** Delete if committed `.gemini/settings.json` lists `AGENTS.md` under `context.fileName`. Otherwise keep `@AGENTS.md`.
- **`.cursorrules`.** Delete only where Cursor was the reader. Report the priority change for Zed, which reads this file before `AGENTS.md`.

Exceptions

- **Scoped rules** stay intact. Check `.cursor/rules/**/*.mdc` with globs, `.claude/rules/*.md` with `paths` and `.github/instructions/*.instructions.md` with `applyTo`. Report root duplicates. Folding loses scope.
- **Tracked `AGENTS.override.md`.** Keep, never fold and report first. It replaces the adjacent file for all Codex users. Ask about removal.
- **Private files** such as `CLAUDE.local.md` and uncommitted overrides stay private. Never fold. Report [loading effects](#a-file-can-switch-the-root-file-off). Deletion requires explicit file-specific consent.
- **Uncommitted repo-wide files** such as a new `CLAUDE.md`. Fold only if named in the request, otherwise ask whose file it is. Keep unless separately authorized by name to delete or replace with a pointer.
- **Ancestor `CLAUDE.md`.** Report its effect on default loading. Never read or remove it.
- **`CLAUDE.md` with just an import of `AGENTS.md`, or a symlink to it,** are pointers. Nothing to fold. Keep where needed and require separate removal approval.
- **`AGENTS.md` symlinked to another client's file.** Fold the target's rules into a real `AGENTS.md` before touching the target.
- **Other files**, including `.rules`, `AGENT.md`, `.clinerules` and `.windsurfrules`. Leave intact, skip folding and list in the gap report.

For each `@path` import name the disposition in the plan. Default to **taken over** by reading and classifying the rules. **Linked, loads no longer** replaces automatic loading with a relative link and needs consent for that import. Follow chains to the end (Claude Code resolves up to four hops). Report missing targets and omit dead links. Fold as plain Markdown without frontmatter or client XML.

### The pointer that may stay

A client's own file stays as **exactly one line**, the import of `AGENTS.md` written relative to that file — `@AGENTS.md` beside it, `@../AGENTS.md` in `.claude/CLAUDE.md` — where that client imports and would otherwise load nothing or something else:

- **Claude Code** reads `AGENTS.md` by itself from v2.1.277, and until v2.1.281 not in every session (Bedrock, telemetry off). An older or restricted session needs the pointer. So does a repo that relies on an **`InstructionsLoaded` hook**: the hook fires for a `CLAUDE.md` and for what it imports, and does not fire for an `AGENTS.md` read directly — deleting `CLAUDE.md` there silently switches the hook off.
- **Gemini CLI** reads `GEMINI.md` unless its settings list another name.

### A file can switch the root file off

- While a `CLAUDE.md`, a `.claude/CLAUDE.md` or a `CLAUDE.local.md` exists **in the working directory or any directory above it**, Claude Code does not read `AGENTS.md` by default. The client's _Project instructions_ setting loads both.
- While an `AGENTS.override.md` exists in a directory, Codex reads it there **instead of** `AGENTS.md`.

This skill touches neither; it reports each, with what it switches off and for whom.

## Clients

The linked documentation describes `AGENTS.md` support as of **2026-11-26**. This skill does no client testing. Recheck the authoritative pages after a few months. For unlisted clients or surfaces keep their files and report the gap.

- **[Claude Code](https://code.claude.com/docs/en/memory)** reads it from v2.1.277, in every session from v2.1.281. Check [overrides](#a-file-can-switch-the-root-file-off) and [hooks](#the-pointer-that-may-stay).
- **[Codex](https://learn.chatgpt.com/docs/agent-configuration/agents-md)** reads one file per directory from root to working directory, preferring `AGENTS.override.md`. Default combined limit is 32 KiB.
- **[Cursor](https://cursor.com/docs/context/rules)** reads root and nested files. Its own `.cursor/rules` accepts folders and `.mdc` files, ignoring plain `.md`.
- **[OpenCode](https://opencode.ai/docs/rules/)** falls back to `CLAUDE.md` per directory [from v2](https://opencode.ai/docs/migrate-v1/). In v1 a root `AGENTS.md` hid nested `CLAUDE.md` because lookup stopped at the first matching name.
- **[GitHub Copilot](https://docs.github.com/en/copilot/reference/custom-instructions-support)** supports VS Code chat, CLI, github.com code review and the cloud agent on github.com, VS Code, JetBrains, Xcode and Eclipse. It excludes IDE code review and chat on github.com, Visual Studio, JetBrains, Xcode and Eclipse. All these surfaces except Eclipse code review read `.github/copilot-instructions.md`.
- **[VS Code](https://code.visualstudio.com/docs/agents/reference/custom-instructions-reference)** uses `chat.useAgentsMdFile` for root and experimental `chat.useNestedAgentsMdFiles` (default off) for nested files in the local harness slated for removal in February 2027. The Copilot harness reads from root to working directory.
- **[Gemini CLI](https://geminicli.com/docs/cli/gemini-md/)** requires `AGENTS.md` in `settings.json` under `context.fileName`. Default `GEMINI.md` supports `@file.md` imports. Its docs announce Antigravity CLI for some accounts.
- **[Zed](https://zed.dev/docs/ai/instructions)** uses the first match in order — `.rules`, `.cursorrules`, `.windsurfrules`, `.clinerules`, `.github/copilot-instructions.md`, `AGENT.md`, `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`. Report when a retained Copilot file hides `AGENTS.md` from Zed.
- **[Aider](https://aider.chat/docs/usage/conventions.html)** needs explicit loading via chat `/read AGENTS.md`, CLI `--read AGENTS.md` or `read: AGENTS.md` in `.aider.conf.yml`. Its docs describe generic conventions files.

Keep universal rules in plain Markdown at the root. Nested files and imports reach fewer readers. The [budget](SKILL.md#budget) limits per-run cost well below documented client limits.

## Why so little

The file's length costs tokens on every run. Repository overviews showed little benefit in [Gloaguen et al.](https://arxiv.org/abs/2602.11988). Keep exact commands, prohibitions and rules the code cannot show, in [house order](SKILL.md#structure--the-house-order). A surviving line names enforcement where it exists. Report gaps.

## Nested files

A nested `AGENTS.md` is for a subtree whose rules **differ** from the root's — another package manager, another gate, generated files of its own. It holds only the difference and repeats nothing from the root. Scaffold none unasked: a monorepo whose packages share one gate needs one file. Fold a nested `CLAUDE.md` into an `AGENTS.md` in the same directory, never into the root.

## Config

[Resolve the project config](#reading-the-config). Show sources for inferred values. Use `--committed-only` to distinguish explicit settings.

| Key        | Effect                                                                             |
| :--------- | :--------------------------------------------------------------------------------- |
| `verify`   | the repo's gate command — the first row of the Commands table                      |
| `pr.base`  | the branch work starts from and targets. State it only when explicitly configured. |
| `language` | default English for new files. Preserve the existing language when reconciling.    |

```sh
# $resolved comes from the resolver — see "Reading the config" below.
verify=$(printf '%s' "$resolved" | jq -er '.verify // empty' 2>/dev/null) || verify=
explicit=$(sh "$skill/templates/resolve-config.sh" --committed-only) || exit
base=$(printf '%s' "$explicit" | jq -r '.pr.base // empty') || exit
lang=$(printf '%s' "$resolved" | jq -er '.language // empty' 2>/dev/null) || lang=
```

Use the [fallbacks](#derivation-table) for absent config. Never guess or cache. Reread instructions and owners every run.

<skills-config>

### Reading the config

[The resolver](templates/resolve-config.sh) reads one optional root `.tituskirch-skills.{json,yaml,yml}` at HEAD or a separately confirmed private config. A sibling is data only. See **Private project store** in `update-tituskirch-skills`.

Reject repo-selected tools. For any recorded choice, including refusal, export verified `TITUSKIRCH_PROJECT_TOOL`, the absolute path to `project-store.py` in setup's installed `templates` directory. Recheck `--project` before reads and writes. Hold on unconfirmed, lost or changed bindings, including in workers.

- **Shared work helpers** (`dependencies.tsv`) need exported `TITUSKIRCH_RUNTIME_SCOPES` (extra absolute registry roots, one per line), then `TITUSKIRCH_RUNTIME_BINDINGS=$(sh "$skill/templates/resolve-config.sh" --bind) || exit`. Export both.
- **Standalone** uses `bindings=$(sh "$skill/templates/check-dependencies.sh" "$skill") || exit` (add `--scope <root>` as needed). Repeat with `--recheck "$bindings"` before use.
- For `--optional <name-or-config-key>` add `--candidate "$value"` if selectable. Keep required and extended plans. Recheck with identical flags. Use stated fallbacks.

```sh
skill=/absolute/path/to/this/skill
resolve_config() { sh "$skill/templates/resolve-config.sh" "$@"; }

# Resolve all keys as JSON.
resolved=$(resolve_config) || exit
[ -n "$resolved" ] || resolved='{}'
value=$(resolve_config --get section.key --default 'the default') || exit
attended=$(resolve_config --attended) || exit
```

`--get` keeps false, defaults only absent/null keys and prints arrays line by line. `--detect` advises. Honor refusals. Ask only on material gaps. Missing verification cannot pass.

Pin explicit policy with `--repo DIR --revision REV --committed-only`. Only setup reconciles retired keys and decodes legacy files (`--document`).

`--explain` lists sources and holds. Before acting repeat `--check ACTION` per relevant scope including `write` for mutations. On error stop dependent work and report diagnostics and remaining state.

### Attended or not

Only on explicit instruction pass `TITUSKIRCH_SKILLS_UNATTENDED=1` through workers, retries and continuations. CI grants nothing.

Announce the plan before unattended work. Previews stop there. Unattended, allow only scoped Git-restorable edits, dependency-file updates and staging or committing named changes. Exclude ambiguous scope, foreign staged or shared work, ref deletion, destructive changes, history rewrites and all tracker writes. Without an operator report questions and skip unapproved actions without queuing writes.

Verify outward grants per action, target and scope. Private preferences grant none. Separately enforce governing pushed policy, the sole source of standing grants. Recheck item approval against destination and revision before push and handoff. Personal grants never transfer. Escalation needs independent authority. Default-branch merges and releases require humans.

</skills-config>
