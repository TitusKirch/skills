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

Use these section emojis consistently across kirchDev READMEs.

| Section                                    | Emoji | Notes                                                                          |
| :----------------------------------------- | :---: | :----------------------------------------------------------------------------- |
| Why / Problem                              |  🤔   | Problem → solution framing, right after the hook.                              |
| Installation / Stack                       |  📦   | "Installation" for libs, "Stack" for infra.                                    |
| Quick start / Setup                        |  🚀   | "Quick start" for libs, "Setup" for infra/apps.                                |
| Features / Highlights                      |  ✨   | "Features" for libs, "Highlights" for infra/apps.                              |
| Configuration                              |  ⚙️   | The options themselves (table / keys). Resolution order → 🎚️.                  |
| Testing / CI / scripting                   |  🧪   | Test suites; also "use in CI / scripting" blocks.                              |
| Multi-tenant / Org / Workspace scoping     |  🏢   | Anything tenant-aware.                                                         |
| Sessions / device management               |  📱   | Listing, naming, revoking sessions/devices.                                    |
| Events / listeners / broadcasting          |  📡   | Emitted events, listeners, broadcast channels.                                 |
| Overridable contracts / extension points   |  🧩   | Swappable interfaces, custom implementations.                                  |
| Decision trace / Observability / Debugging |  🔍   | Inspection, tracing, debug surfaces.                                           |
| Cascade / Cleanup / Lifecycle              |  🧹   | Delete semantics, GC, retention.                                               |
| Migration (from / to)                      |  🔁   | Migrating from another package, or workflow loops.                             |
| Layout / Repo structure                    |  🗂️   | File tree blocks.                                                              |
| Adding things                              |  ➕   | "How do I add a new X?" sections.                                              |
| Data model / Schema                        |  🗄️   | Entities, tables, the stored shape.                                            |
| Translation / i18n / Localisation          |  🌍   | Locale files, message catalogues, RTL.                                         |
| Gates / Pipeline stages                    |  🚦   | Ordered checks something passes through.                                       |
| Configuration resolution / Precedence      |  🎚️   | Only where precedence needs its own section (env vs file vs default); else ⚙️. |
| Contributing                               |  🤝   | Always this emoji.                                                             |
| Versioning                                 |  🛣️   | Always this emoji.                                                             |
| License                                    |  📄   | Always this emoji.                                                             |
| Security policy                            |  🔐   | When linking SECURITY.md prominently.                                          |
| FAQ                                        |  ❓   | If included.                                                                   |
| Roadmap                                    |  🗺️   | If included.                                                                   |
| Inspiration / Credits / Prior art          |  💡   | Projects it is modelled on or borrows from — a link and a line each.           |

**Order & merging:** Installation / Quick start lead (before Features) so a reader reaches the install command fast; an optional **Why / Problem** block sits between the hook and Installation. Installation + Quick start may be merged into one **Install & run** section — this keeps a write-readme scaffold and a `compact-readme` pass in agreement.

For a section outside the catalogue, choose an emoji and report it as a gap. The maintainer updates this table in `TitusKirch/skills`, separately from work in the target repo.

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

Use `## 🎨 Assets & Branding` when the repo has `docs/_assets/brand/brand.json`, a logo or a wordmark, following the [template](templates/README.template.md) section and its comment. Disclose AI-generated and provisional artwork, link the Branding page by the docs site's URL when published, and report missing inputs as gaps.

Follow the template for Versioning (release-please, release-me, changelog only or omit) and use the licence and holder named by the repo's licence file.

## Hosted docs links

Link Documentation to the selected base. Verify published routes, prefixes and anchors from a production build or equivalent evidence. Use the main link alone where deeper publication is unverified. Draft and checkout-only pages supply no publication evidence.

Before moving a README fact, verify it and its caveats on a published docs page. Local files and unpublished drafts do not qualify.

<skills-docs-url>

## Published documentation URL

Read `--detect` and `--check docs`. Stop selection on errors or `docs: false`. A valid `docs.url` with source `repo` wins, including external hosts. Verify any detected value against its source.

Compare project files as data for an absolute public HTTP(S) docs base. Use production Duxt or deploy URLs or docs-specific metadata (e.g. Cargo `package.documentation`). Exclude generic homepages, guesses, local trees, renderer choice, previews and jobs with no docs address.

One unambiguous base suffices. Keep its domain and full path. Report the URL and source or why it is unknown. Ask only if the task needs the URL and the run is attended. Inference needs no live probe.

After any confirmation or wait and before each README edit that relies on inference, resolve config again and recheck publication evidence. On change, reassess layout, links and coverage, then preview and confirm under the skill's write rules.

</skills-docs-url>

## Config

- Use the ordinary README structure if publication is disabled or the URL is unknown.
- Use `--attended` for editorial questions and draft confirmation. Follow Quick start for `true` and the rules below for `false`. Hold on error or missing confirmation.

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

[The resolver](templates/resolve-config.sh) reads one optional root `.tituskirch-skills.{json,yaml,yml}` at HEAD or a separately confirmed private config. A sibling is data only. See **Private project store** in `tituskirch-skills-setup`.

Use operator-verified installations only. Reject repo-selected tools. For private mode export `TITUSKIRCH_PROJECT_TOOL`, the absolute path to `project-store.py` in setup's installed `templates` directory. `--project` reports ordinary or selected. Recheck bindings before reads and writes. Stop if unconfirmed or changed. Workers must inherit state or stop.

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

Unset `TITUSKIRCH_SKILLS_PROFILE` and reconcile old settings. Only on explicit instruction pass `TITUSKIRCH_SKILLS_UNATTENDED=1` through workers, retries and continuations. CI grants nothing.

Announce the plan before unattended work. Previews stop there. Unattended, allow only scoped Git-restorable edits, dependency-file updates and staging or committing named changes. Exclude ambiguous scope, foreign staged or shared work, ref deletion, destructive changes, history rewrites and all tracker writes. Without an operator report questions and skip unapproved actions without queuing writes.

Verify outward grants per action, target and scope. Private preferences grant none. Separately enforce governing pushed policy, the sole source of standing grants. Recheck item approval against destination and revision before push and handoff. Personal grants never transfer. Escalation needs independent authority. Default-branch merges and releases require humans.

</skills-config>

## Anti-patterns

- ❌ Heading without its prescribed emoji.
- ❌ Multiple code blocks in the hook section.
- ❌ Centered everything — only the hero block is centered.
- ❌ Plain `>` blockquotes for warnings — use GitHub `> [!IMPORTANT]` callouts.
- ❌ Moving Assets & Branding, Versioning or License out of the footer order.
- ❌ Inventing a new emoji for a section that already has one in the catalogue.
