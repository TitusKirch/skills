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

Copy the Versioning and License blocks from [the template](templates/README.template.md). Its comments cover release-please, release-me, linking a changelog alone and omitting Versioning. Use the template's licence and holder only where the repo's licence file names them.

## Hosted docs links

Use the declared `docs.url` as the Documentation link. Inspect repository files only. Add a section link where it helps and the repo establishes the published target through an existing site link or an absolute doc path under its declared `docs.render`. Preserve the site's published path prefix where the repo establishes one. With no proven section target, use the main link alone.

Read the current README and candidate docs pages before replacing existing detail. Check that the fact appears on a published page, including any caveats. A local file or unpublished draft alone gives readers no published destination.

## Config

- `docs.url` alone enables hosted mode. Read it with `--get docs.url` after [resolving config](#reading-the-config). An empty result, including under `docs: false`, uses the ordinary structure. A `docs/` folder, a manifest or forge homepage, `docs.render` alone and deployment workflows do not enable this mode.
- Read `--attended` for editorial questions and draft confirmation. Absent or `true` follows Quick start. With `false`, use the rules below.

Unattended behavior:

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

The config is `.tituskirch-skills.json` at the **consuming repo's** root — committed, optional, shared by every TitusKirch skill. Absent means detection and built-in defaults, no error, but a profile named explicitly must exist. [`tituskirch-skills.schema.json`](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json) defines its keys, types and defaults.

**Read it through [`templates/resolve-config.sh`](templates/resolve-config.sh), never from the file**: the script applies the selected profile and the user's private config files, and checks them all.

```sh
# Fill in this skill's own directory — the path this file was loaded from, not the
# repo being worked on. No variable holds it.
skill=/absolute/path/to/this/skill

# The whole config as JSON, the `$resolved` other recipes read. Empty: no config file.
resolved=$(sh "$skill/templates/resolve-config.sh") || exit
[ -n "$resolved" ] || resolved='{}'

# One key with its documented default, and whether a human is there: true or false.
value=$(sh "$skill/templates/resolve-config.sh" --get section.key --default 'the default') || exit
attended=$(sh "$skill/templates/resolve-config.sh" --attended) || exit
```

- **A non-zero exit stops the run.** Report the script's message: what is wrong and what fixes it. Carrying on with `{}` would pass the defaults off as the repo's settings.
- **`--get` tells "off" from "absent".** It prints `false` for a key set to `false`, and the default only for an absent or `null` one; where a skill gives `null` a meaning of its own, use the recipe it brings. An array prints one entry per line.
- **Resolve into a variable, then use it.** Never let a substitution reach a command flag directly: some tools ignore an empty value instead of matching nothing.
- **Name the private layers a plan relies on.** `--explain` prints which layer and profile set each key, and in `selectedBy` what selected the profile, never a value. Where a value or the profile a plan acts on came from the `global` or `local` file, the plan says so. Never dump the private files.
- **Snippets are POSIX `sh`**: no `[[ ]]`, no arrays, no `<<<`, nothing that differs between GNU and BSD coreutils.

### Attended or not

**`attended: false` says nobody is at the terminal.** It changes what a skill does where it would **stop for an answer**, and it holds back **every action that leaves the machine**, whether or not its step asked. Nothing else changes, and an attended run changes nothing at all. A profile sets it, never the base config, which local sessions read too: `{ "profiles": { "unattended": { "attended": false } } }`, launched as `TITUSKIRCH_SKILLS_PROFILE=unattended`.

Wherever a skill acts "only after confirmation", unattended that means:

| The step would …                              | Unattended, the skill                                                                                  |
| :-------------------------------------------- | :----------------------------------------------------------------------------------------------------- |
| hold an interview — a grilling pass, a dialog | holds none, **whatever `grillWith` says**; it reports the open questions instead                       |
| confirm a local write on the list below       | **announces** the plan, then proceeds                                                                  |
| confirm anything else, or an outward action   | **skips** that step unless a standing approval covers it, finishes what does not depend on it, reports |

**Announce and proceed — the whole list**, each only where the requested operation covers it: **scoped working-tree edits git can restore**, **dependency-file updates**, and **staging and committing the named changes once the plan was shown**. A preview-only or plan-only request still stops at the plan.

**Still a human's, never announced past:** ref deletion, destructive changes, history rewrites, foreign staged or shared work, an ambiguous scope, and **every tracker write** — an issue, a comment, a label, a state, a `local` tracker's issue file included.

**Unattended, an action that leaves the machine** needs a **standing approval** covering that action, its target and its scope; `attended: false` is none. The `approved` lifecycle label covers the implement loop's documented push, pull request and hand-off for that issue. A committed config key naming an action and its destination — `mergeDeps.merge`, a configured follow-up collection — covers exactly those. A merge into the default branch and a release are **never** covered, even where a config key would make them without asking, so read the target an action actually has — a request's own base, not the expected one — before taking it.

**Without one, the action is skipped, and nothing is queued or written to an inbox.** The report names the target, the planned action and the approval it would need. An issue moves to `escalated` (`blocked` where that label is off) only where the skill's workflow already has authority to write that state.

</skills-config>

## Anti-patterns

- ❌ Heading without its prescribed emoji.
- ❌ Multiple code blocks in the hook section.
- ❌ Centered everything — only the hero block is centered.
- ❌ Plain `>` blockquotes for warnings — use GitHub `> [!IMPORTANT]` callouts.
- ❌ Reordering Versioning / License away from the end.
- ❌ Inventing a new emoji for a section that already has one in the catalogue.
