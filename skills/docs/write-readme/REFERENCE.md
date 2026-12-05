# write-readme — Reference

## Hero emoji (project type)

| Emoji | Project type                         |
| :---: | :----------------------------------- |
|  🛡️   | Security / authz / policy libraries  |
|  📱   | Device / session management          |
|  🏗️   | Infrastructure / IaC                 |
|  📚   | Documentation / knowledge bases      |
|  🧰   | Developer tooling / CLIs             |
|  🖥️   | TUI / terminal apps                  |
|  🧩   | Skills / plugins / extensions        |
|  ⚡   | Performance / runtime libraries      |
|  🤖   | Agents / automation                  |
|  📦   | Generic library / package (fallback) |

Pick one and use it consistently across the README's `# {emoji} {name}` and any social-card / banner art.

## Section emoji catalogue

These are the **prescribed** emojis for recurring sections. Use the same emoji for the same kind of section across all kirchDev READMEs — readers should be able to find "Versioning" by scanning for 🛣️ without reading the heading.

| Section                                    | Emoji | Notes                                                                                               |
| :----------------------------------------- | :---: | :-------------------------------------------------------------------------------------------------- |
| Why / Problem                              |  🤔   | Problem → solution framing, right after the hook.                                                   |
| Installation / Stack                       |  📦   | "Installation" for libs, "Stack" for infra.                                                         |
| Quick start / Setup                        |  🚀   | "Quick start" for libs, "Setup" for infra/apps.                                                     |
| Features / Highlights                      |  ✨   | "Features" for libs, "Highlights" for infra/apps.                                                   |
| Configuration                              |  ⚙️   | The options themselves (table / keys). Not for resolution order — see 🎚️.                           |
| Testing / CI / scripting                   |  🧪   | Test suites; also "use in CI / scripting" blocks.                                                   |
| Multi-tenant / Org / Workspace scoping     |  🏢   | Anything tenant-aware.                                                                              |
| Sessions / device management               |  📱   | Listing, naming, revoking sessions/devices.                                                         |
| Events / listeners / broadcasting          |  📡   | Emitted events, listeners, broadcast channels.                                                      |
| Overridable contracts / extension points   |  🧩   | Swappable interfaces, custom implementations.                                                       |
| Decision trace / Observability / Debugging |  🔍   | Inspection, tracing, debug surfaces.                                                                |
| Cascade / Cleanup / Lifecycle              |  🧹   | Delete semantics, GC, retention.                                                                    |
| Migration (from / to)                      |  🔁   | Migrating from another package, or workflow loops.                                                  |
| Layout / Repo structure                    |  🗂️   | File tree blocks.                                                                                   |
| Adding things                              |  ➕   | "How do I add a new X?" sections.                                                                   |
| Data model / Schema                        |  🗄️   | Entities, tables, the stored shape.                                                                 |
| Translation / i18n / Localisation          |  🌍   | Locale files, message catalogues, RTL.                                                              |
| Gates / Pipeline stages                    |  🚦   | Ordered checks something passes through.                                                            |
| Configuration resolution / Precedence      |  🎚️   | Only when precedence needs a section of its own (env vs file vs default). A plain option list → ⚙️. |
| Contributing                               |  🤝   | Always this emoji.                                                                                  |
| Versioning                                 |  🛣️   | Always this emoji.                                                                                  |
| License                                    |  📄   | Always this emoji.                                                                                  |
| Security policy                            |  🔐   | When linking SECURITY.md prominently.                                                               |
| FAQ                                        |  ❓   | If included.                                                                                        |
| Roadmap                                    |  🗺️   | If included.                                                                                        |
| Inspiration / Credits / Prior art          |  💡   | Projects this one is modelled on or borrows from — a link and one line each.                        |

**Order & merging:** Installation / Quick start lead (before Features) so a reader reaches the install command fast; an optional **Why / Problem** block sits between the hook and Installation. Installation + Quick start may be merged into one **Install & run** section — this keeps a write-readme scaffold and a `compact-readme` pass in agreement.

If you need a section that's not in the catalogue, pick a sensible emoji and **report it in the gap report** — a `write-readme` run never edits this table itself. The run happens in the **target** repo while the catalogue ships with the skill, so there is no "same PR" the entry could land in; a human folds it into the catalogue here, in `TitusKirch/skills`, and the next README then stays consistent.

## Feature-bullet emojis

Each bullet starts with an emoji that reflects the feature's nature — these are free-form, but stay tight and scannable. Common picks:

| Theme               | Suggested emoji |
| :------------------ | :-------------- |
| Roles / identity    | 🎭              |
| Tenants / orgs      | 🏢              |
| Gates / routing     | 🚪              |
| Performance / cache | ⚡              |
| Inspection / trace  | 🔍              |
| Runtime / Octane    | 🚀              |
| Configuration       | 🧰              |
| Testing             | 🧪              |
| Security defaults   | 🛡️              |
| YAML / declarative  | 🧩              |
| Lifecycle / archive | 🗂️              |
| Auth / GitHub App   | 🤖              |
| CI / plan-on-PR     | 📋              |
| Apply / deploy      | 🚀              |
| Save / persistence  | 💾              |
| Warning / guard     | ⚠️              |
| Mouse / input       | 🖱️              |
| Navigation / panes  | 🧭              |
| Toggle / enable     | ☑️              |

## Badges

Use shields.io with `style=flat-square`. **Never invent new colors** — pick from the palette below so every kirchDev README shares the same visual fingerprint. If a badge purpose isn't covered here, **report it in the gap report** instead of editing this table — the same rule the section catalogue above carries, and for the same reason: the run happens in the target repo, the palette lives with the skill.

### Badge color palette

| Token     |   Hex    | Swatch | Use for                                                                                         |
| :-------- | :------: | :----: | :---------------------------------------------------------------------------------------------- |
| `primary` | `4f46e5` |   🟣   | Identity badges — package version, total downloads, GitHub release. One badge type per repo.    |
| `neutral` | `8993be` |   ⚪   | Runtime / dependency version badges (PHP, Node, Python, Go) — anything language-agnostic.       |
| `success` | `10b981` |   🟢   | License badge. Also: "tests passing", coverage ≥ threshold, status badges with green semantics. |
| `laravel` | `ff2d20` |   🔴   | Laravel-specific dependency badges only. Do not reuse for generic "error/critical."             |
| `php`     | `777bb4` |   🟦   | PHP-branded badges (rare — `neutral` is preferred unless the badge is explicitly PHP-themed).   |
| `node`    | `5fa04e` |   🟩   | Node-branded badges (rare — `neutral` is preferred).                                            |
| `warning` | `f59e0b` |   🟠   | Reserved for "alpha / unstable / experimental" status badges. Use sparingly.                    |

Rules:

- **No `color=` query param ⇒ shields' default blue.** Always pass one of the tokens above.
- **CI / Tests badge has no color override** — it reflects build status (green/red) on its own.
- **License is always `success` (`10b981`).**
- **Version + downloads share `primary` (`4f46e5`)** — they're a logical pair.

### Standard sets

**Published Composer packages:**

```markdown
[![Latest Version on Packagist](https://img.shields.io/packagist/v/{vendor}/{pkg}.svg?style=flat-square&color=4f46e5)](https://packagist.org/packages/{vendor}/{pkg})
[![Total Downloads](https://img.shields.io/packagist/dt/{vendor}/{pkg}.svg?style=flat-square&color=4f46e5)](https://packagist.org/packages/{vendor}/{pkg})
[![Tests](https://img.shields.io/github/actions/workflow/status/{owner}/{repo}/ci.yml?branch=main&style=flat-square&label=tests)](https://github.com/{owner}/{repo}/actions/workflows/ci.yml)
[![PHP Version](https://img.shields.io/packagist/dependency-v/{vendor}/{pkg}/php?style=flat-square&color=8993be)](https://packagist.org/packages/{vendor}/{pkg})
[![License: MIT](https://img.shields.io/packagist/l/{vendor}/{pkg}.svg?style=flat-square&color=10b981)](LICENSE)
```

**Published npm packages:**

```markdown
[![npm Version](https://img.shields.io/npm/v/{pkg}.svg?style=flat-square&color=4f46e5)](https://www.npmjs.com/package/{pkg})
[![Downloads](https://img.shields.io/npm/dm/{pkg}.svg?style=flat-square&color=4f46e5)](https://www.npmjs.com/package/{pkg})
[![Tests](https://img.shields.io/github/actions/workflow/status/{owner}/{repo}/ci.yml?branch=main&style=flat-square&label=tests)](https://github.com/{owner}/{repo}/actions/workflows/ci.yml)
[![Node Version](https://img.shields.io/node/v/{pkg}.svg?style=flat-square&color=8993be)](https://www.npmjs.com/package/{pkg})
[![License: MIT](https://img.shields.io/npm/l/{pkg}.svg?style=flat-square&color=10b981)](LICENSE)
```

> [!NOTE]
> **Bun-only / non-`npx`-compatible packages:** skip the npm badge set entirely. The version and downloads badges imply `npx {pkg}` works — showing them on a package that only runs under `bunx` (or requires a global install) is semantically wrong, even if the numbers are correct.

**Bun engine badge** (use in place of the Node version badge for Bun-only packages — shields has no dynamic `engines.bun` lookup, so the version is static and must be bumped manually in the README when `package.json#engines.bun` changes):

```markdown
[![Bun Version](https://img.shields.io/badge/bun-{minVersion}%2B-8993be?style=flat-square)](https://bun.sh)
```

**Laravel-specific framework badge** (add alongside the standard PHP set when the package is Laravel-only):

```markdown
[![Laravel Version](https://img.shields.io/packagist/dependency-v/{vendor}/{pkg}/illuminate%2Fsupport?style=flat-square&label=laravel&color=ff2d20)](https://packagist.org/packages/{vendor}/{pkg})
```

**Claude Code skills repos** (add at the top of the hero block, separate from the regular badge row):

```markdown
[![skills.sh](https://skills.sh/b/{owner}/{repo})](https://skills.sh/{owner}/{repo})
```

The `skills.sh` badge is **self-styled** by the registry — do not pass `style=` or `color=`. It renders the live install count from the [skills.sh](https://skills.sh) leaderboard and links to the repo's detail page.

**Internal infrastructure / private repos:** omit badges entirely.

## Hook block — patterns

The hook is the first thing after the hero. Pick the format that best fits the project:

- **Library** → minimal usage line(s):

  ```php
  Pbac::withOrganisation($org->id, fn () => $user->can('members.invite')); // ✅
  ```

- **IaC / declarative** → a tiny YAML/HCL snippet that shows the contract:

  ```yaml
  repositories:
    my-new-repo:
      description: 'Something cool.'
  ```

- **CLI** → a single command + expected output line.

- **CLI with multiple invocation forms** (e.g. `bunx` / `npx` / global) → a bash block with one command per line and an inline comment naming the form:

  ```bash
  bunx {pkg}              # one-off, no install
  bun add -g {pkg} && {pkg}  # global install
  ```

Always follow the hook with **one** plain sentence summarising the value (no list, no second snippet). Example:

> That's it. Tenant-aware authorization in one line, native Laravel `Gate` semantics, no manual scope plumbing.

## Closing footer (mandatory)

The `## 🛣️ Versioning` and `## 📄 License` blocks live at the end of [`templates/README.template.md`](templates/README.template.md) — the single source for their wording and the `[MIT](LICENSE) © …` author line. Copy them from there; never retype the author/license line by hand. The Versioning line has one variant per release setup, all spelled out in the template's comment: release-please named, release-me named, the changelog linked alone where no release tool is detected — and no block where there is neither a tool nor a `CHANGELOG.md`.

## Config

**This skill owns no config section.** It reads one root key, and only to know whether anybody will answer its two questions — the editorial choices at Quick start step 1 and the confirmation at Workflow step 3:

| Key        | Use                                                                                                                            |
| :--------- | :----------------------------------------------------------------------------------------------------------------------------- |
| `attended` | `false` → nobody is at the terminal; the two questions resolve as below. Absent or `true` → ask, exactly as the workflow says. |

Read it with the recipe under **Attended or not** below — `$resolved` comes from the resolver, and without `jq` the value is the one your own read of the file found. Unattended, the questions resolve one way each:

- **An editorial choice left open** — a tagline no manifest description fits, a hero emoji, which of several hooks leads, an optional section the request does not settle — is **reported** as open. The run ends at the draft and writes nothing; a guessed choice is the drift this skill exists to prevent.
- **The write itself** is a scoped working-tree edit git can restore **only where git holds every byte it replaces**: `README.md` is one tracked regular file, no index flag hides its edits, neither the working tree nor the index differs from `HEAD`, and a checkout of `HEAD` gives back the working file **byte for byte**. The recipe below decides it, from the repository root; only `restorable` with exit status 0 lets the draft be shown and the file written without waiting. Every other answer holds, and so does a check that fails to run — an untracked, ignored, modified, staged, flagged or missing `README.md`, a symlink, a preview-only request, or another owner's repo (**Style rules** in `SKILL.md`) stops at the draft, and the report says what it waits on.

An empty `git status` is not that answer: with `status.showUntrackedFiles=no` an untracked README prints nothing, and so does a tracked one whose edits hide behind `skip-worktree` or `assume-unchanged`, which `git diff` skips too. Both diffs can pass and still lose bytes, too: they compare the working file **after** its clean filter, so a filter that keeps a line out of every commit — a draft, a local note — leaves `git diff` quiet while the file holds bytes no commit has. So the flags are read from the index first, then both diffs are asked, and last the file is hashed raw against what a checkout of `HEAD` would write; a filter or line-ending conversion that does not give back the same bytes holds, and so does one that fails:

```sh
# readme-restorable:begin
# From the repository root. `restorable` and exit 0 only where git can give back every byte
# the write replaces; anything else — a check that fails included — prints `hold: <reason>`.
f=README.md
hold() { echo "hold: $1"; exit 1; }
[ -e "$f" ] || [ -L "$f" ] || hold "$f is missing"
[ -f "$f" ] && [ ! -L "$f" ] || hold "$f is not a regular file"
flags=$(git ls-files -v -- "$f") || hold "git could not read the index"
case $flags in
  "H $f") ;;
  "") hold "$f is not tracked (untracked or ignored)" ;;
  "S $f" | "h $f" | "s $f") hold "an index flag (skip-worktree or assume-unchanged) hides its edits" ;;
  *) hold "$f is not one cleanly tracked entry: $flags" ;;
esac
entry=$(git ls-files -s -- "$f") || hold "git could not read the index"
case $entry in
  "100644 "* | "100755 "*) ;;
  *) hold "$f is not tracked as a regular file" ;;
esac
git diff --quiet -- "$f" || hold "$f differs in the working tree, or git diff failed"
git diff --cached --quiet -- "$f" || hold "$f has a staged change, or git diff failed"
git cat-file --filters "HEAD:$f" >/dev/null || hold "git could not check out $f from HEAD"
want=$(git cat-file --filters "HEAD:$f" | git hash-object --no-filters --stdin) || hold "git could not hash a checkout of $f"
have=$(git hash-object --no-filters -- "$f") || hold "git could not hash $f"
[ -n "$want" ] && [ "$want" = "$have" ] || hold "a checkout of HEAD does not give back $f byte for byte (a filter or line-ending conversion keeps bytes out of the commit)"
echo restorable
# readme-restorable:end
```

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

## Anti-patterns

- ❌ Heading without its prescribed emoji.
- ❌ Multiple code blocks in the hook section.
- ❌ Centered everything — only the hero block is centered.
- ❌ Plain `>` blockquotes for warnings — use GitHub `> [!IMPORTANT]` callouts.
- ❌ Reordering Versioning / License away from the end.
- ❌ Inventing a new emoji for a section that already has one in the catalogue.
