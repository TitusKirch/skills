# write-agent-instructions — reference

Supporting detail for the [`write-agent-instructions`](SKILL.md) skill: what each section holds, where every derived fact comes from, where traps are found, the rules a cut follows, and what each client needs in order to read the file.

## Section catalogue

The order in [SKILL.md](SKILL.md#structure--the-house-order) is fixed. What each section is **for**, and what it turns into when written the other way:

| Section             | Holds                                                                                                                                   | Never                                                                              |
| :------------------ | :-------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------- |
| Title + orientation | `# AGENTS.md`, then one to three sentences: what the repo is, where its unit of work lives, and a link to the file that owns the layout | An architecture tour, a directory tree, the stack list — a manifest says the stack |
| Commands            | The gate first. Then a command only when it needs a note: a required order, a side effect, a way to run a single test file              | Every script in the manifest; a row whose note repeats the command's name          |
| Never               | A prohibition with its reason: a generated file and the source to edit instead, a hook that is not bypassed, a path that is off limits  | A prohibition no agent would attempt; a rule with no reason an agent can act on    |
| Traps               | What looks right and is not: a setting that is silently ignored, a check that runs on some triggers only, a tool that reports success   | A known bug waiting for its fix — that is an open item                             |
| Where it is decided | One line per owning document, as a relative link                                                                                        | A summary of the linked file                                                       |

**A workaround the repo needs today is a trap, written as the rule** — "Run `pnpm codegen` twice; the first pass only writes the manifest." The bug behind it lives in the tracker, and the line names no deadline: "until #123 is fixed" is a status, and it stays in the file long after the fix.

**The orientation is the section most often overwritten.** An overview of the codebase is what a generated instruction file is mostly made of, and it is the part that helps least: an agent finds the layout by listing the tree, and the overview is out of date after the next refactoring. One sentence on what the repo is, one on where the unit of work lives, and a link.

## Derivation table

One row per fact the file may state. **Owner** is read first; the fallback chain runs left to right; **never** names what must not stand in for it. Deriving a fact does not put it in the file — [What earns a line](SKILL.md#what-earns-a-line) decides that afterwards.

| Fact                    | Owner → fallback                                                                                                      | Never                                                                                                        |
| :---------------------- | :-------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------- |
| **Gate command**        | the root `verify` key → a `verify` / `check` / `test` script in the manifest → the command CI runs → ask              | the script's **body** in place of its name; a command in no manifest; a call the manifest kind does not have |
| **Package manager**     | the committed lockfile → a `packageManager` pin                                                                       | `npm` because the manifest is a `package.json`                                                               |
| **Commands with notes** | the manifest's scripts, a `Makefile`, a `justfile`, `composer.json` scripts — each read for what its name hides       | every script; a flag guessed from another tool                                                               |
| **Single-test command** | the test runner's own config and the manifest's test script                                                           | a filter flag the runner does not have                                                                       |
| **Generated artifacts** | the generator's script and what it writes → `linguist-generated` in `.gitattributes` → a "do not edit" header         | a path assumed generated because it looks it                                                                 |
| **Base branch**         | `pr.base` in the config — stated only where it is set                                                                 | `main` by assumption; the branch the session happens to be on                                                |
| **Commit convention**   | a commitlint config → the hook that runs it → the last ~50 commit subjects                                            | "Conventional Commits" out of habit                                                                          |
| **Hooks**               | `.husky/` and the lint-staged config → another hook manager's config                                                  | a hook the repo does not install                                                                             |
| **CI behaviour**        | the workflow files: triggers, path filters, draft conditions, required checks                                         | how CI behaved in another repo                                                                               |
| **Runtime floor**       | `engines` → `.nvmrc` / `.tool-versions` / `mise.toml` → the CI matrix — stated only where a wrong version fails oddly | the version installed on this machine                                                                        |

**Where the config and a repo file disagree, the config wins** — it is the file the maintainer edited on purpose. Where two _files_ disagree, nothing wins: the run asks, with both candidates and their sources.

**The gate's row states three things, each derived by itself** — never one from another:

| What                 | Read from                                                                                         | Written as                                                                                                                                    |
| :------------------- | :------------------------------------------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------- |
| **The command**      | the chain above                                                                                   | spelled the way its owner runs it ([below](#recipes)) — a `package.json` script is not a `Makefile` target, and Cargo has no scripts          |
| **What it covers**   | what the command runs — the script's body, the target's recipe — **and** what CI runs beside it   | "tests only" where that is all it is. Where CI checks more than the command, the row names what: "CI also runs `make verify`: lint and build" |
| **When it must run** | a pre-push hook, a line in the contributor guide, a required check — something the repo **shows** | only where shown. "Run before every push" is a rule, and a rule nothing in the repo backs is not written                                      |

A `test` script the fallback found is a **partial check**, and the row says so; it is not promoted to "the gate" because it came first in the chain.

### Recipes

All reads. Nothing here writes.

```sh
# instruction-inventory:begin
# Every instruction file of any client, root and nested: three listings, one status each.
# Each is a single `git ls-files` call, which this skill may run without asking.

# In a commit. The mode comes first: 120000 is a link — a pointer to wherever
# `readlink <path>` says, not a copy.
git ls-files --cached --stage -- ':(glob)**/AGENTS.md' ':(glob)**/AGENT.md' ':(glob)**/AGENTS.override.md' \
  ':(glob)**/CLAUDE.md' ':(glob)**/CLAUDE.local.md' ':(glob)**/GEMINI.md' \
  .github/copilot-instructions.md ':(glob).github/instructions/**' \
  ':(glob)**/.cursorrules' ':(glob)**/.cursor/rules/**' ':(glob)**/.claude/rules/**' \
  ':(glob)**/.windsurfrules' ':(glob)**/.windsurf/rules/**' \
  ':(glob)**/.clinerules' ':(glob)**/.clinerules/**' ':(glob)**/.rules'

# In no commit and not ignored. Git cannot bring these back.
git ls-files --others --exclude-standard -- ':(glob)**/AGENTS.md' ':(glob)**/AGENT.md' ':(glob)**/AGENTS.override.md' \
  ':(glob)**/CLAUDE.md' ':(glob)**/CLAUDE.local.md' ':(glob)**/GEMINI.md' \
  .github/copilot-instructions.md ':(glob).github/instructions/**' \
  ':(glob)**/.cursorrules' ':(glob)**/.cursor/rules/**' ':(glob)**/.claude/rules/**' \
  ':(glob)**/.windsurfrules' ':(glob)**/.windsurf/rules/**' \
  ':(glob)**/.clinerules' ':(glob)**/.clinerules/**' ':(glob)**/.rules'

# Ignored: local by intent, and as unrecoverable.
git ls-files --others --ignored --exclude-standard -- ':(glob)**/AGENTS.md' ':(glob)**/AGENT.md' ':(glob)**/AGENTS.override.md' \
  ':(glob)**/CLAUDE.md' ':(glob)**/CLAUDE.local.md' ':(glob)**/GEMINI.md' \
  .github/copilot-instructions.md ':(glob).github/instructions/**' \
  ':(glob)**/.cursorrules' ':(glob)**/.cursor/rules/**' ':(glob)**/.claude/rules/**' \
  ':(glob)**/.windsurfrules' ':(glob)**/.windsurf/rules/**' \
  ':(glob)**/.clinerules' ':(glob)**/.clinerules/**' ':(glob)**/.rules'
# instruction-inventory:end

# The budget is measured, before and after — and BEFORE the file exists, from the text
# itself. Nothing is written to measure it.
wc -w AGENTS.md
wc -w <<'DRAFT'
…the planned file, as the plan shows it…
DRAFT

# Gate command — the root key, then the script the manifest declares.
# Take the script's KEY and prefix the package manager; never take its VALUE.
verify=$(printf '%s' "$resolved" | jq -er '.verify // empty' 2>/dev/null) || verify=
if [ -z "$verify" ]; then
  key=$(jq -er '.scripts | if has("verify") then "verify"
                           elif has("check") then "check"
                           elif has("test")  then "test"
                           else empty end' package.json 2>/dev/null) || key=
  [ -n "$key" ] && [ -n "$pm" ] && verify="$pm run $key"
fi

# status-scan:begin
# A search aid for "What never goes in": the wording of that table, and nothing more.
grep -n -i -w -E 'todo|fixme|xxx|wip|tbd' AGENTS.md
grep -n -i -E 'not (yet )?(final|finished|done|stable|ready)|work in progress|early stage|experimental|(may|might|will|subject to) change|for now|(is|are|being) migrat|coming soon|next steps|roadmap|planned|recently|\[ \]|noch nicht (final|fertig|stabil|abgeschlossen)|vorläufig|geplant|in arbeit|demnächst|experimentell|frühes stadium|kann sich (noch )?ändern|wird (gerade |derzeit )?migriert|kürzlich' AGENTS.md
# status-scan:end
```

**Above the repo is not git's to list.** Look for a `CLAUDE.md`, a `.claude/CLAUDE.md` or a `CLAUDE.local.md` in each directory from the repo's parent upwards: one there counts for Claude Code as one in the repo does, and no migrate job can remove it.

**`$pm` is the package manager the lockfile names** — `pnpm-lock.yaml` → pnpm, `package-lock.json` → npm, `bun.lock` → bun, `yarn.lock` → yarn, `composer.lock` → composer, `Cargo.lock` → cargo. **The call follows the kind of manifest that owns the command**: `<pm> run <key>` for a script in a `package.json` (the shorthand `<pm> <key>` where the repo's own workflows type it that way), `composer <key>` for one in `composer.json`, `make <target>` for a `Makefile`, `just <recipe>` for a `justfile`. **Cargo has no scripts** — its checks are its own subcommands (`cargo test --locked`, `cargo clippy`), and `cargo run test` runs a binary. In a tree with more than one manifest each command is written with the one it belongs to, and from the directory it runs in.

**The scan is an optional search aid, and it finds candidates, not verdicts.** It knows the wording of the table — "early stage", "may change", "is migrating" — and no more: a status note needs none of these words ("we will revisit this", "this section is a draft"), and a rule may hold one of them. "Use the currently checked-out branch" and "Temporary files go in `tmp/`" are rules, which is why `currently` and `temporary` are not on the list. So read each hit in its sentence, and read the whole file whether or not anything hit: what is measured is the file that results, not what the pattern caught.

**A missing `jq` does not stop the derivation** — read the manifest with `Read` and take the same values. It stops only the config resolution, which the [config section](#config) covers.

### Finding traps

A trap is something the repo does that an agent would not guess from the file it is editing. They are found in configuration, not in prose:

| Look in                                          | For                                                                                                  |
| :----------------------------------------------- | :--------------------------------------------------------------------------------------------------- |
| Hook and lint-staged configuration               | What runs on commit, and what it rewrites while doing so                                             |
| Workflow files                                   | A check that runs only on some triggers or paths; a draft condition; a job that is required to pass  |
| Generator, sync and codegen scripts              | Files that are overwritten on the next run, and the command that must follow an edit to their source |
| The package manager's and the toolchain's config | A non-default setting that changes behaviour: a strict flag, a release-age gate, an exact pin        |
| Test setup                                       | A service, a file or a variable a test needs and fails without — or, worse, passes without           |
| Release configuration                            | Which commit types reach the changelog, and from which branch a release is cut                       |

**State each as what happens and what to do**, not as a description of the tool. "pnpm only; an `.npmrc` setting other than auth is silently ignored" is a trap. "This project uses pnpm" is the lockfile's statement, repeated.

**Finding none is a result.** A trap is never invented to fill the section, and never carried over from another repo because it was true there.

## Cut rules

- **Read the file whole before classifying.** A statement's class depends on the sentences around it, not on a grep hit.
- **Classify per statement, not per section.** A "Testing" section is usually one rule that passes (the single-test command), one copy of the manifest, and one status note.
- **`drop: owned` needs the owner opened.** A statement leaves on that ground only after the owning file was read and found to say the same. Where the owner says something else, that is a contradiction to report, not a duplicate to drop.
- **A tightened rule keeps its content.** Every command, path, number, condition and prohibition of the old sentence appears in the new one, and so does its reason. Check the pair before showing it: "Before you push you should always make sure the checks pass, i.e. run `make check`, because CI runs the same" → "Run `make check` before every push — CI runs the same." What may go is the hedge, the filler and the second explanation.
- **Meaning is never repaired on the way.** A rule that reads wrong is reported and kept as it is; correcting it is the reconcile job, against the file that owns the fact. A reason nothing in the repo backs — "CI runs the same" where there is no workflow — is kept and reported the same way.
- **`hold` is the class for doubt.** A statement that might be worth keeping and has no other home stays. Deleting the only copy of a release runbook to reach a word count is the failure this class exists to prevent.
- **A fact only this file states is held too.** "Node 22" where no `engines` field, version file or workflow says so fails [the repo backs it](SKILL.md#what-earns-a-line) — and is still the only copy. It stays, flagged, until the user drops it or its owner states it. That owner is often a manifest, which this skill never edits: name the field and leave it to the user.
- **An open item hiding a rule keeps the rule.** "- [ ] until the upload test is fixed, run `pnpm test --retry=2`" leaves as an open item and stays as a trap: "Run `pnpm test --retry=2` — the upload test is flaky."
- **Order the plan by what leaves**: statements from [What never goes in](SKILL.md#what-never-goes-in) first, then the duplicates, then the tightened pairs, then what is held.
- **The file's language stays.** A cut never translates ([config](#config)).
- **A cut is finished when a second run finds nothing** — not when the budget is met. A file of real rules over the budget is reported with what earns the length, and left.

## Which files fold

One file states the repo's rules; every other repo-wide instruction file is a second copy that drifts. **But a file is also how one client finds its rules**, and deleting it changes what that client loads. So each file gets two answers: what happens to its **statements**, and what happens to the **file**.

| File                                                                                                                                                 | Its statements                                                                                                                         | The file                                                                                                                                                                                      |
| :--------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CLAUDE.md`, `.claude/CLAUDE.md` — tracked                                                                                                           | **Fold**                                                                                                                               | **Deleted** where every Claude Code session in use reads `AGENTS.md` by itself; otherwise **one pointer line**, `@AGENTS.md` ([below](#the-pointer-that-may-stay))                            |
| `.github/copilot-instructions.md` — tracked                                                                                                          | **Fold**                                                                                                                               | **Deleted** only where every Copilot surface in use reads `AGENTS.md`. Chat in JetBrains, Visual Studio, Xcode, Eclipse and on github.com does not — there the file **stays**                 |
| `GEMINI.md` — tracked                                                                                                                                | **Fold**                                                                                                                               | **Deleted** where a committed `.gemini/settings.json` lists `AGENTS.md` under `context.fileName`; otherwise **one pointer line**, `@AGENTS.md` — Gemini CLI imports, and has rules either way |
| `.cursorrules` — tracked                                                                                                                             | **Fold**                                                                                                                               | **Deleted** where Cursor is the client that read it: it reads `AGENTS.md`. Named in the report where Zed is in use — it takes the first file it finds, and this one comes before `AGENTS.md`  |
| A path-scoped rule — `.cursor/rules/**/*.mdc` with globs, `.claude/rules/*.md` with `paths`, `.github/instructions/*.instructions.md` with `applyTo` | **Stay** — report one that repeats the root file                                                                                       | **Stays.** Its scope is information `AGENTS.md` cannot carry                                                                                                                                  |
| `AGENTS.override.md` — **tracked**                                                                                                                   | **Reported**, not folded                                                                                                               | **Stays, and is named first in the report**: while it exists, Codex reads it **instead of** the `AGENTS.md` beside it, for everyone who clones the repo. Removing it is a decision to ask for |
| A **local** file in no commit — `CLAUDE.local.md`, an `AGENTS.override.md` nobody committed                                                          | **Not folded** — its content is one person's                                                                                           | **Left alone.** Deleted only on a yes that names it: git cannot bring it back. Report it where it changes what a client loads ([below](#a-file-can-switch-the-root-file-off))                 |
| A **repo-wide** file in no commit — a `CLAUDE.md` that was never added                                                                               | **Fold where the request names it** — classified like any other, and what is personal or secret stays out. Not named → ask whose it is | **Kept.** It is as unrecoverable as a local file: deleted only on a yes that names it, never on the plan's yes                                                                                |
| A `CLAUDE.md` **above the repo**                                                                                                                     | **Not read**                                                                                                                           | **Not this repo's.** Reported: while it exists, Claude Code does not read this repo's `AGENTS.md` by default                                                                                  |
| A `CLAUDE.md` that is one import line, or a symlink **to** `AGENTS.md`                                                                               | Nothing to fold                                                                                                                        | **A pointer, not a copy.** Stays where a client needs it; removed only on its own yes                                                                                                         |
| `AGENTS.md` that is a symlink **to** `CLAUDE.md` (or another client's file)                                                                          | **Fold** the target's                                                                                                                  | The link is replaced by a real `AGENTS.md` holding the result — **before** the target is touched, so no step leaves a link pointing at nothing                                                |
| Any other client's file, and any name not in this table — `.rules`, `AGENT.md`, `.clinerules`, `.windsurfrules`                                      | **Not folded**                                                                                                                         | **Left in place**, named in the gap report. An unknown name is not a deletion order                                                                                                           |

**Whose file it is comes from git, not from its name.** The [inventory](#recipes) says for each file whether it is tracked, untracked, ignored, a link and where to, or above the repo — and the row follows from that: an `AGENTS.override.md` is a shared file in one repo and a private one in the next, and a `CLAUDE.md` nobody ever committed is as unrecoverable as a `CLAUDE.local.md`. Where that cannot be settled — a file modified but never staged, a link whose target is outside the repo — the file is held and asked about.

**Folding is classifying.** Nothing is copied across wholesale: every statement of a folding file goes through [What earns a line](SKILL.md#what-earns-a-line) and [What never goes in](SKILL.md#what-never-goes-in), and the plan lists what does not come along. A file is deleted only when each of its statements has a place in the plan — kept, dropped with a reason, or held.

**A file is deleted only where the loading is shown.** "Shown" is one of three things: the request names the clients and surfaces in use; a committed client configuration settles it (`.gemini/settings.json`, a `.claude/settings.json` that sets _Project instructions_); or the user answers the plan's question. A client being on the [table](#clients) with a "yes" is not that — the table says what a client **can** read, not which surface of it this team opens. **Not shown → the file stays or becomes a pointer**, and the plan says so in the file's line.

**A folded file is removed with `rm`, and the deletion is left unstaged** — staging belongs to the commit, which is not this skill's. The command is deliberately not pre-approved: it is the one step here that removes something, so it asks.

**An import is settled by name, not by syntax.** A `@path` import pulls another file's text into every session. The plan says for each one:

- **taken over** — the imported file is read, and its rules are classified into `AGENTS.md` like any other statement. This is the default: a session knows afterwards what it knew before.
- **linked, loads no longer** — the import becomes a relative link, and the rule behind it is from then on something an agent has to open a file to find. Offered only as a choice, and taken only on a yes for that import.

An import chain is followed to its end (Claude Code resolves up to four hops), and an import whose target is missing is reported, not carried across as a dead link. Frontmatter and a client's XML tags do not come along either way: the statement behind them is folded as plain Markdown.

### The pointer that may stay

The default is one file. A client's own file stays as **exactly one line** — `@AGENTS.md` — where that client imports and would otherwise load nothing or something else:

- **Claude Code** reads `AGENTS.md` by itself from v2.1.277, and until v2.1.281 not in every session (Bedrock, telemetry off). An older or restricted session needs the pointer. So does a repo that relies on an **`InstructionsLoaded` hook**: the hook fires for a `CLAUDE.md` and for what it imports, and does not fire for an `AGENTS.md` read directly — deleting `CLAUDE.md` there silently switches the hook off.
- **Gemini CLI** reads `GEMINI.md` unless its settings list another name. A `GEMINI.md` of one import line keeps it loading the shared file without a setting.

Anything more than that line makes it a second file again.

### A file can switch the root file off

- While a `CLAUDE.md`, a `.claude/CLAUDE.md` or a `CLAUDE.local.md` exists **in the working directory or any directory above it**, Claude Code does not read `AGENTS.md` by default. That includes one above the repo, which no migrate job can remove. The way out is the client's _Project instructions_ setting, which loads both.
- While an `AGENTS.override.md` exists in a directory, Codex reads it there **instead of** `AGENTS.md`.

This skill touches neither; it reports each, with what it switches off and for whom.

## Clients

What each client's own documentation says about `AGENTS.md` — **checked against the linked pages on 2026-11-26**. Documented behaviour, not something this skill tests: a client changes faster than this table does, and its own page is the authority. A row older than a few months is a reason to open the page, not to trust the row.

| Client         | Reads `AGENTS.md`                                                                                                                                                                                                                                      | Worth knowing                                                                                                                                                                                                                                                                            |
| :------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code    | From v2.1.277 (every session from v2.1.281) — by default only while no `CLAUDE.md`, `.claude/CLAUDE.md` or `CLAUDE.local.md` sits in the working directory **or above it**                                                                             | Its _Project instructions_ setting can load both. `InstructionsLoaded` hooks fire for `CLAUDE.md` and its imports, not for `AGENTS.md` ([memory](https://code.claude.com/docs/en/memory))                                                                                                |
| Codex          | Yes — from the repo root down to the working directory, one file per directory                                                                                                                                                                         | In a directory with an `AGENTS.override.md` that file is read **instead**. All files together are cut off at 32 KiB by default ([AGENTS.md guide](https://learn.chatgpt.com/docs/agent-configuration/agents-md))                                                                         |
| Cursor         | Yes — in the project root and in subdirectories                                                                                                                                                                                                        | Project rules live in `.cursor/rules`, folders allowed, and only as `.mdc` — a plain `.md` there is ignored ([rules](https://cursor.com/docs/context/rules))                                                                                                                             |
| OpenCode       | Yes                                                                                                                                                                                                                                                    | Falls back to `CLAUDE.md` where there is no `AGENTS.md` — **per directory from v2**; v1 stopped at the first name found anywhere up the tree, so a root `AGENTS.md` hid a nested `CLAUDE.md` ([rules](https://opencode.ai/docs/rules/), [v1 → v2](https://opencode.ai/docs/migrate-v1/)) |
| GitHub Copilot | **By surface.** Yes: chat in VS Code, the cloud agent (github.com, VS Code, JetBrains, Xcode, Eclipse), code review on github.com, Copilot CLI. **No**: chat on github.com, chat in Visual Studio, JetBrains, Xcode and Eclipse, code review in an IDE | `.github/copilot-instructions.md` is read on every one of those surfaces except code review in Eclipse ([support matrix](https://docs.github.com/en/copilot/reference/custom-instructions-support))                                                                                      |
| … in VS Code   | The root file where `chat.useAgentsMdFile` is on; nested files need `chat.useNestedAgentsMdFiles`, experimental and off by default                                                                                                                     | That is the local harness, announced for removal in February 2027; the Copilot harness finds the file at the root and on the way to the working directory ([reference](https://code.visualstudio.com/docs/agents/reference/custom-instructions-reference))                               |
| Gemini CLI     | Only once `context.fileName` in its `settings.json` lists `AGENTS.md`                                                                                                                                                                                  | Its default file is `GEMINI.md`, which can import another file with `@file.md`. Its page announces a successor, Antigravity CLI, for some accounts ([context files](https://geminicli.com/docs/cli/gemini-md/))                                                                          |
| Zed            | Yes — but it uses the **first** file it finds: `.rules`, `.cursorrules`, `.windsurfrules`, `.clinerules`, `.github/copilot-instructions.md`, `AGENT.md`, then `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`                                                    | A kept `.github/copilot-instructions.md` hides `AGENTS.md` from Zed — say so where both clients are in use ([instructions](https://zed.dev/docs/ai/instructions))                                                                                                                        |
| Aider          | Only when told to read it: `/read AGENTS.md` in the chat, `--read AGENTS.md` on the command line, or `read: AGENTS.md` in `.aider.conf.yml`                                                                                                            | Its page documents the mechanism for any conventions file and does not name `AGENTS.md` ([conventions](https://aider.chat/docs/usage/conventions.html))                                                                                                                                  |

Three things follow for the file itself:

- **A rule every agent has to follow belongs in the root file.** Nested files are read by fewer clients, and not in the same way.
- **Plain Markdown is the common subset.** An `@path` import is expanded by some clients and passed on as text by others, so a rule behind an import reaches only some agents.
- **No documented limit comes near the [budget](SKILL.md#budget).** The budget is about what a line costs on every run, not about what a client can load.

**A client or a surface missing from the table is not assumed either way.** Leave its file in place and name it in the gap report.

## Why so little

The file is loaded on every run, so its length is a recurring cost — and the measured benefit of a long one is small. A 2026 study of repository context files found that they do "not generally improve task success rates, while increasing inference cost by over 20% on average", and that repository overviews in particular "are not helpful" ([Gloaguen et al.](https://arxiv.org/abs/2602.11988)). The clients' own guides agree on a narrow core: the exact commands, the do-not rules, and only what the code does not show. That core is the [house order](SKILL.md#structure--the-house-order).

**A rule that has to hold every time is a hook's job, not a sentence's.** Where the repo enforces it, the file says so in a clause, so the agent is not surprised; where nothing enforces it, the report says that — the line alone guarantees nothing.

## Nested files

A nested `AGENTS.md` is for a subtree whose rules **differ** from the root's — another package manager, another gate, generated files of its own. It holds only the difference and repeats nothing from the root. Scaffold none unasked: a monorepo whose packages share one gate needs one file. Fold a nested `CLAUDE.md` into an `AGENTS.md` in the same directory, never into the root.

## Config

`.tituskirch-skills.json` at the consuming repo's root is an optional, committed config shared across TitusKirch skills. This skill owns **no section of its own** — it reads three keys, each a fact about the repo rather than about a skill. **Resolve it before reading it** — [Reading the config](#reading-the-config) is the single statement of how, including what happens when `jq` is absent.

| Key        | Effect                                                                                                        |
| :--------- | :------------------------------------------------------------------------------------------------------------ |
| `verify`   | the repo's gate command — the first row of the Commands table                                                 |
| `pr.base`  | the branch work starts from and targets; stated in the file only where this key is set                        |
| `language` | the file's language; falls back to the existing file's language, then `en`. A reply follows the conversation. |

```sh
# $resolved comes from the resolver — see "Reading the config" below.
verify=$(printf '%s' "$resolved" | jq -er '.verify // empty' 2>/dev/null) || verify=
base=$(printf '%s' "$resolved" | jq -er '.pr.base // empty' 2>/dev/null) || base=
lang=$(printf '%s' "$resolved" | jq -er '.language // empty' 2>/dev/null) || lang=
```

Each falls back to the [derivation table](#derivation-table) when absent — an absent config is never an error, and never a reason to guess. This skill keeps **no cache**: the instruction files and the files they describe are live state, read fresh every run.

<skills-config>

### Reading the config

The config is `.tituskirch-skills.json` at the **consuming repo's** root — committed, optional, and shared by every TitusKirch skill. Absent means detection and built-in defaults, never an error. Its keys, types and defaults are defined by [`tituskirch-skills.schema.json`](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json).

**Two private layers sit around it**, both optional and never committed: the user's **global** file, `$XDG_CONFIG_HOME/tituskirch-skills/config.json` (else `~/.config/tituskirch-skills/config.json`), for personal defaults in every repo, and the clone's **repo-local** `.tituskirch-skills.local.json` beside the committed file, for one machine's overrides of this repo. Later layers win — global, then committed, then repo-local — by the merge rule below. A private layer may set **only** the keys the schema marks `x-privateLayer`, the personal and machine settings, and nothing beneath one; any other key is refused with its path and layer, and a private value never replaces a non-object the committed config holds above it, so a committed `"work": false` stays off. Trust, the verification command, lifecycle labels and merge authority stay governed by the committed file. The repo-local file is **clone-wide**: a linked worktree reads the main worktree's local file and its own committed config, and a tracked local file is refused.

**Resolve it before reading it.** A repo may define `profiles` — named overlays for an execution context, so a remote runner can open pull requests where a local session commits directly. [`templates/resolve-config.sh`](templates/resolve-config.sh) prints the resolved config, and every skill ships the same copy, so they all see the same values:

```sh
# Fill in this skill's own directory — the path this file was loaded from, not the
# repo being worked on. It is a blank to fill, not a variable that is already set.
skill=/absolute/path/to/this/skill

resolved=$(sh "$skill/templates/resolve-config.sh"); status=$?
case $status in
0)  [ -n "$resolved" ] || resolved='{}' ;;   # ran fine; empty means the repo has no config
10) resolved= ;;                           # no jq — read the file yourself, see below
*)  echo "resolve-config failed ($status)" >&2; exit 1 ;;   # 11: unknown profile named · 12: not one JSON object · 13: private layer refused · 14: renamed key
esac
```

**A failure here is never silent.** Any exit other than `0` or `10` means the resolver could not be found, could not run, was told to select a profile the config does not define, found a config file that is not exactly one JSON object — an empty file, two documents and an array all exit `12`, because a file that is there and unreadable is a broken config and never "no config" — refused a private layer with exit `13`, naming the file and each key it may not set, or found a renamed `work.labels` key — `ready`, `working`, `reviewRequested`, `needsHuman` or `done`, in the base or in any profile — and exits `14`, naming the key it is now (`approved`, `implementing`, `awaitingReview`, `escalated`, `accepted`). The same exit `14` stops a skill keyed under its old name — an entry under `agents` or `maintainRepo.schedule` keyed `work-implement`, `work-implement-queue`, `work-review`, `work-review-queue`, `vhs-demo` or `tituskirch-skills-config`, in the base or in any profile — reported as an unknown skill and naming the skill's new name, never read as the new one. The only wrong response is to carry on with `{}` — that reports the repo's defaults as if they were its settings. Stop and say what failed.

The profile comes from `TITUSKIRCH_SKILLS_PROFILE`, falling back to `ci` when `CI` holds a truthy value, then to the repo-local file's `defaultProfile`, then to the global file's, and to no profile otherwise. An unset name, or a detected `ci` the config does not define, yields the base config unchanged; so does a private `defaultProfile` naming no defined profile, with a notice. A `TITUSKIRCH_SKILLS_PROFILE` naming no defined profile exits `11` — a renamed profile stops the run rather than silently dropping its overlay. Any layer may define profiles: definitions merge by name in layer order, a private layer's fragment may set only what the layer itself may, and the selected profile is applied once, last.

**The merge is a rule, not just a command.** Objects merge recursively at any depth, arrays and scalars are replaced rather than concatenated, an explicit `null` sets null rather than deleting a key, and `profiles` is dropped from the result, as is `defaultProfile`. Any path that resolves the config by other means owes the same semantics.

**Name the private layers a plan relies on.** Where a value the plan acts on came from the global or repo-local file, the plan says which — `sh "$skill/templates/resolve-config.sh" --explain` prints, per leaf key, the layer and profile that set it, never a value, and `selectedBy` names what selected the profile — `env`, `ci`, or the `local` or `global` file's default. A profile a private default selected is a private layer the plan relies on, even where every value it sets is committed. Name only what the plan relies on; never dump the private files.

**A committed revision read from a copy keeps the clone.** Where a recipe resolves a committed file written to a temporary path, it passes `--repo <checkout>` before the path, so the clone's private layers, and the profile they select, apply to the copy as they do to the working tree.

**`jq` may not be installed.** It ships preinstalled on none of Windows, macOS or Linux, and `gh`'s built-in `--jq` is no substitute — that filters API responses, it cannot read a local file. `resolve-config.sh` exits `10` in that case. Do **not** fall through to defaults: `Read` each layer that exists, refuse a private layer setting an unmarked key, stop on a renamed `work.labels` key or a skill keyed under its old name as exit `14` would, apply the merge rule above, and carry on with the repo's real values. Nothing else is needed — no Node, no Python.

**Guard every read, resolve into a variable, then use it.** Never let a substitution reach a command flag directly — `jq -r` prints the literal string `null` for a missing key, and an empty value is silently ignored by some tools rather than matching nothing:

```sh
value=$(printf '%s' "$resolved" | jq -er '.section.key // empty' 2>/dev/null) || value=
[ -n "$value" ] || value=<documented default>
```

**Tell "off" apart from "absent".** `// empty` collapses `false` and a missing key into the same empty string, which turns a deliberately disabled mechanic into its default. Where a key may be `false`, resolve it as `select(. != null) | tostring` and test for the string afterwards.

**Snippets are POSIX `sh`.** No `[[ ]]`, no arrays, no `<<<`, and nothing that differs between GNU and BSD coreutils — the shell is whatever the user runs.

### Attended or not

**The root `attended` key says whether a human is at the terminal**, and it changes one thing: what a skill does at a step where it would otherwise **stop for an answer**. A step that never asked behaves exactly as before — **except an action that leaves the machine**, which the standing-approval rule below governs whether or not its step asked. An attended run — `true`, or the key absent — changes nothing at all. Only an explicit `false` is unattended:

```sh
# Without jq the resolver exited 10 and nothing here can read $resolved: set manual to the
# `attended` your own read of the file found — `true` or `false`, the selected profile's
# overlay applied by the merge rule above, `true` where neither sets it. A blank to fill.
manual=
if command -v jq >/dev/null 2>&1; then
  attended=true; [ "$(printf '%s' "$resolved" | jq -r '.attended == false' 2>/dev/null)" = true ] && attended=false
else
  case $manual in
  true | false) attended=$manual ;;
  *) echo "attended: no jq, and manual holds no value read from the file" >&2; exit 1 ;;
  esac
fi
```

**Without `jq`, the file decides, never the default.** A blank left unfilled stops the run rather than reading as attended — attended is the one answer that leaves an unattended session waiting for input nobody gives.

**Select it through a profile, never the base config**, which local sessions read too. No profile is built in; this is the one to copy, launched as `TITUSKIRCH_SKILLS_PROFILE=unattended`:

```json
{ "profiles": { "unattended": { "attended": false } } }
```

Because the switch is config, every client reads the same answer — unlike a client's own frontmatter, which another client ignores. Unattended, each stop resolves one way:

| The step would …                              | Unattended, the skill                                                                                  |
| :-------------------------------------------- | :----------------------------------------------------------------------------------------------------- |
| hold an interview — a grilling pass, a dialog | holds none, **whatever `grillWith` says**; it reports the open questions instead                       |
| confirm a local write on the list below       | **announces** the plan, then proceeds                                                                  |
| confirm anything else, or an outward action   | **skips** that step unless a standing approval covers it, finishes what does not depend on it, reports |

**Announce and proceed — the whole list**, each only where the requested operation covers it: **scoped working-tree edits git can restore**, **dependency-file updates**, and **staging and committing the named changes once the plan was shown**. A preview-only or plan-only request still stops at the plan.

**Still a human's, never announced past:** ref deletion, destructive changes, history rewrites, foreign staged or shared work, an ambiguous scope, and **every tracker write** — an issue, a comment, a label, a state, a `local` tracker's issue file included although it is a file.

**An action that leaves the machine** runs unattended only under a **standing approval** covering that action, its target and its scope. The `approved` lifecycle label covers the implement loop's documented push, pull request and hand-off for that issue. A committed config key naming an action and its destination — `mergeDeps.merge`, a configured follow-up collection — covers exactly that action and destination. A merge into the default branch and a release are **never** covered — not even where a config key would make them without asking, so a run reads the target an action actually has (a request's own base, not the one it was expected to have) before taking it. `attended: false` grants no permission by itself.

**Without such an approval the action is skipped and reported — nothing is queued or written to an inbox.** The run finishes the work that does not depend on it, and its report names the action's target, the planned action and the approval it would need. An issue moves to `escalated` (`blocked` where that label is off) only where the skill's workflow already has authority to write that state. Wherever a skill says it acts "only after confirmation", this section is what that means unattended.

</skills-config>
