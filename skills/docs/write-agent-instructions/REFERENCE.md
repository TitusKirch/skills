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

| Fact                    | Owner → fallback                                                                                                      | Never                                                                |
| :---------------------- | :-------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------- |
| **Gate command**        | the root `verify` key → a `verify` / `check` / `test` script in the manifest → the command CI runs → ask              | the script's **body** in place of its name; a command in no manifest |
| **Package manager**     | the committed lockfile → a `packageManager` pin                                                                       | `npm` because the manifest is a `package.json`                       |
| **Commands with notes** | the manifest's scripts, a `Makefile`, a `justfile`, `composer.json` scripts — each read for what its name hides       | every script; a flag guessed from another tool                       |
| **Single-test command** | the test runner's own config and the manifest's test script                                                           | a filter flag the runner does not have                               |
| **Generated artifacts** | the generator's script and what it writes → `linguist-generated` in `.gitattributes` → a "do not edit" header         | a path assumed generated because it looks it                         |
| **Base branch**         | `pr.base` in the config — stated only where it is set                                                                 | `main` by assumption; the branch the session happens to be on        |
| **Commit convention**   | a commitlint config → the hook that runs it → the last ~50 commit subjects                                            | "Conventional Commits" out of habit                                  |
| **Hooks**               | `.husky/` and the lint-staged config → another hook manager's config                                                  | a hook the repo does not install                                     |
| **CI behaviour**        | the workflow files: triggers, path filters, draft conditions, required checks                                         | how CI behaved in another repo                                       |
| **Runtime floor**       | `engines` → `.nvmrc` / `.tool-versions` / `mise.toml` → the CI matrix — stated only where a wrong version fails oddly | the version installed on this machine                                |

**Where the config and a repo file disagree, the config wins** — it is the file the maintainer edited on purpose. Where two _files_ disagree, nothing wins: the run asks, with both candidates and their sources.

### Recipes

All reads. Nothing here writes.

```sh
# Every instruction file the repo carries, of any client, root and nested.
git ls-files --cached --others --exclude-standard -- \
  ':(glob)**/AGENTS.md' ':(glob)**/CLAUDE.md' ':(glob)**/GEMINI.md' \
  .github/copilot-instructions.md ':(glob).github/instructions/**' \
  .cursorrules ':(glob).cursor/rules/**' ':(glob).claude/rules/**' \
  .windsurfrules ':(glob).windsurf/rules/**' ':(glob).clinerules*'

# Local files are ignored on purpose, so the listing above skips them. Ask by name.
git ls-files --others --ignored --exclude-standard -- \
  ':(glob)**/CLAUDE.local.md' ':(glob)**/AGENTS.override.md'

# The budget is measured, before and after.
wc -w AGENTS.md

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

# Candidates for "What never goes in" — words first, then phrases.
grep -n -i -w -E 'todo|fixme|xxx|wip|tbd' AGENTS.md
grep -n -i -E 'not (yet )?(final|finished|done|stable|ready)|work in progress|coming soon|next steps|roadmap|planned|for now|temporar|currently|recently|\[ \]|noch nicht|vorläufig|geplant|in arbeit|demnächst' AGENTS.md
```

**`$pm` is the package manager the lockfile names** — `pnpm-lock.yaml` → pnpm, `package-lock.json` → npm, `bun.lock` → bun, `yarn.lock` → yarn, `composer.lock` → composer, `Cargo.lock` → cargo. `<pm> run <key>` is always valid; write the shorthand `<pm> <key>` where the repo's own workflows type it that way.

**The scan finds candidates, not verdicts.** "Use the currently checked-out branch" is a rule and stays; "the API is currently unstable" is a status and goes. Read each hit in its sentence — and read the whole file as well, because a status note needs none of these words ("we will revisit this", "this section is a draft").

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

One file states the repo's rules; every other repo-wide instruction file is a second copy that drifts. What a migrate job does with each file it finds:

| File                                                                                                                                              | What happens                                                   | Why                                                                                                                               |
| :------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------- |
| `CLAUDE.md`, `.claude/CLAUDE.md`                                                                                                                  | **Fold, then delete**                                          | While either exists, Claude Code reads it **instead of** `AGENTS.md`, and a client that reads both gets every rule twice          |
| `.cursorrules`, `.github/copilot-instructions.md`                                                                                                 | **Fold, then delete**                                          | Both clients read `AGENTS.md`; and a client that takes the first file it finds stops here and never reaches `AGENTS.md`           |
| `GEMINI.md`                                                                                                                                       | **Fold, then delete** — the report names the setting           | Gemini CLI reads `AGENTS.md` only once its settings list it; until the user sets that, deleting this file leaves it with no rules |
| A path-scoped rule — `.cursor/rules/*.mdc` with globs, `.claude/rules/*.md` with `paths`, `.github/instructions/*.instructions.md` with `applyTo` | **Stays**                                                      | Its scope is information `AGENTS.md` cannot carry. Report a statement in it that repeats the root file                            |
| A local, uncommitted file — `CLAUDE.local.md`, `AGENTS.override.md`                                                                               | **Left alone** — not read into the file, not edited or deleted | It is one person's, and in no commit. Report it where it changes what a client loads (below)                                      |
| A `CLAUDE.md` that is one import line or a symlink to `AGENTS.md`                                                                                 | **Reported**; removed only on its own yes                      | It is a pointer, not a copy (below)                                                                                               |
| Any other client's file                                                                                                                           | **Left in place**, named in the gap report                     | Folding is safe only once that client is known to read `AGENTS.md` — check its documentation, never assume                        |

**Folding is classifying.** Nothing is copied across wholesale: every statement of a folding file goes through [What earns a line](SKILL.md#what-earns-a-line) and [What never goes in](SKILL.md#what-never-goes-in), and the plan lists what does not come along. A file is deleted only when each of its statements has a place in the plan — kept, dropped with a reason, or held.

**A folded file is removed with `rm`, and the deletion is left unstaged** — staging belongs to the commit, which is not this skill's. The command is deliberately not pre-approved: it is the one step here that removes something, so it asks.

**A file's own syntax does not come along.** A `@path` import, a frontmatter block, a client's XML tag: the statement behind it is folded as plain Markdown, or as a relative link to the file the import named.

**The one pointer that may stay.** The default is one file and no `CLAUDE.md`. Claude Code reads `AGENTS.md` by itself from v2.1.277; an older version, and some restricted setups, cannot. Where the user says such a session has to be served, `CLAUDE.md` stays as exactly one line — `@AGENTS.md` — which imports the file instead of copying it. Anything more than that line makes it a second file again.

**A local file can switch the root file off.** While a `CLAUDE.local.md` exists, Claude Code does not read `AGENTS.md` in that checkout by default. This skill does not touch it; it reports it, together with the way out: the client's _Project instructions_ setting, which can load both.

## Clients

What each client's own documentation says about `AGENTS.md`. **Documented behaviour, not something this skill tests** — a client changes faster than this table does, and its own page is the authority.

| Client         | Reads `AGENTS.md`                                                                                                                     | Worth knowing                                                                                                                                                                                               |
| :------------- | :------------------------------------------------------------------------------------------------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code    | From v2.1.277 — by default only while no `CLAUDE.md`, `.claude/CLAUDE.md` or `CLAUDE.local.md` sits in the working directory or above | Its _Project instructions_ setting can load both ([memory](https://code.claude.com/docs/en/memory))                                                                                                         |
| Codex          | Yes — from the repo root down to the working directory, one file per directory                                                        | All its instruction files together are cut off at 32 KiB by default ([AGENTS.md guide](https://developers.openai.com/codex/guides/agents-md))                                                               |
| Cursor         | Yes — in the project root and in subdirectories                                                                                       | A nested file is combined with its parents; the more specific one takes precedence ([rules](https://cursor.com/docs/context/rules))                                                                         |
| OpenCode       | Yes                                                                                                                                   | In a directory without an `AGENTS.md` it reads a `CLAUDE.md` instead; files are combined, conflicts not resolved ([rules](https://opencode.ai/docs/rules/))                                                 |
| GitHub Copilot | Yes — beside `.github/copilot-instructions.md`                                                                                        | In VS Code the root file is on by default; nested files need an experimental setting ([instructions](https://docs.github.com/en/copilot/how-tos/configure-custom-instructions/add-repository-instructions)) |
| Gemini CLI     | Only once `context.fileName` in its settings lists `AGENTS.md`                                                                        | Its default file is `GEMINI.md` ([context files](https://geminicli.com/docs/cli/gemini-md/))                                                                                                                |
| Zed            | Yes — but it uses the **first** file it finds, and `.cursorrules` and `.github/copilot-instructions.md` come before `AGENTS.md`       | One more reason a folded file is deleted ([instructions](https://zed.dev/docs/ai/instructions))                                                                                                             |
| Aider          | Only once `read: AGENTS.md` is in `.aider.conf.yml`                                                                                   | Named in the format's own FAQ ([agents.md](https://agents.md))                                                                                                                                              |

Three things follow for the file itself:

- **A rule every agent has to follow belongs in the root file.** Nested files are read by fewer clients, and not in the same way.
- **Plain Markdown is the common subset.** An `@path` import is expanded by some clients and passed on as text by others, so a rule behind an import reaches only some agents.
- **No documented limit comes near the [budget](SKILL.md#budget).** The budget is about what a line costs on every run, not about what a client can load.

**A client missing from the table is not assumed either way.** Leave its file in place and name it in the gap report.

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

**Resolve it before reading it.** A repo may define `profiles` — named overlays for an execution context, so a remote runner can open pull requests where a local session commits directly. [`templates/resolve-config.sh`](templates/resolve-config.sh) prints the resolved config, and every skill ships the same copy, so they all see the same values:

```sh
# Fill in this skill's own directory — the path this file was loaded from, not the
# repo being worked on. It is a blank to fill, not a variable that is already set.
skill=/absolute/path/to/this/skill

resolved=$(sh "$skill/templates/resolve-config.sh"); status=$?
case $status in
0)  [ -n "$resolved" ] || resolved='{}' ;;   # ran fine; empty means the repo has no config
10) resolved= ;;                           # no jq — read the file yourself, see below
*)  echo "resolve-config failed ($status)" >&2; exit 1 ;;   # 11: unknown profile named · 12: not one JSON object
esac
```

**A failure here is never silent.** Any exit other than `0` or `10` means the resolver could not be found, could not run, was told to select a profile the config does not define, or found a config file that is not exactly one JSON object — an empty file, two documents and an array all exit `12`, because a file that is there and unreadable is a broken config and never "no config". The only wrong response is to carry on with `{}` — that reports the repo's defaults as if they were its settings. Stop and say what failed.

The profile comes from `TITUSKIRCH_SKILLS_PROFILE`, falling back to `ci` when `CI` holds a truthy value, and to no profile otherwise. An unset name, or a detected `ci` the config does not define, yields the base config unchanged. A `TITUSKIRCH_SKILLS_PROFILE` naming no defined profile exits `11` — a renamed profile stops the run rather than silently dropping its overlay.

**The merge is a rule, not just a command.** Objects merge recursively at any depth, arrays and scalars are replaced rather than concatenated, an explicit `null` sets null rather than deleting a key, and `profiles` is dropped from the result. Any path that resolves the config by other means owes the same semantics.

**`jq` may not be installed.** It ships preinstalled on none of Windows, macOS or Linux, and `gh`'s built-in `--jq` is no substitute — that filters API responses, it cannot read a local file. `resolve-config.sh` exits `10` in that case. Do **not** fall through to defaults: `Read` the file, apply the merge rule above, and carry on with the repo's real values. Nothing else is needed — no Node, no Python.

**Guard every read, resolve into a variable, then use it.** Never let a substitution reach a command flag directly — `jq -r` prints the literal string `null` for a missing key, and an empty value is silently ignored by some tools rather than matching nothing:

```sh
value=$(printf '%s' "$resolved" | jq -er '.section.key // empty' 2>/dev/null) || value=
[ -n "$value" ] || value=<documented default>
```

**Tell "off" apart from "absent".** `// empty` collapses `false` and a missing key into the same empty string, which turns a deliberately disabled mechanic into its default. Where a key may be `false`, resolve it as `select(. != null) | tostring` and test for the string afterwards.

**Snippets are POSIX `sh`.** No `[[ ]]`, no arrays, no `<<<`, and nothing that differs between GNU and BSD coreutils — the shell is whatever the user runs.

</skills-config>
