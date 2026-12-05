# compact-readme — reference

Supporting detail for the [`compact-readme`](SKILL.md) skill: the collapse patterns, and a worked before/after from the envprism repo.

## `<details>` patterns

GitHub renders `<details>` as a native disclosure widget. Keep the `<summary>` short and descriptive; leave a blank line after `</summary>` so the markdown inside renders.

**Full feature list** (categorized superset — every original bullet survives, just grouped):

```markdown
<details>
<summary>Full feature list</summary>

### Discovery & comparison

- **🔍 Auto-discovery** — …
- **🧮 Matrix view** — …

### Editing & write-back

- **✏️ Edit-or-add** — …

</details>
```

**All configuration options** (verbatim tables, only moved):

```markdown
<details>
<summary>All configuration options</summary>

### `discovery`

| Option | Default | What it does |
| :----- | :------ | :----------- |
| …      | …       | …            |

</details>
```

Rules:

- The visible highlights are a **subset** chosen for impact; the `<details>` is the **superset**. Don't drop a bullet on the floor — if it's not a highlight, it goes in the details block.
- Tables move **verbatim** — same columns, same defaults, same wording. Compacting never edits a value.
- Keep it all in one `README.md`. Spinning out to `docs/` is opt-in only.

## Bold-density fix

Before — everything shouted, nothing stands out:

```markdown
- **🧮 Matrix view** — **every** `.env*` file becomes a **column**, every variable a **row**, so **n-way differences** are **visible at a glance**.
```

After — bold the lead phrase only:

```markdown
- **🧮 Matrix view** — every `.env*` file becomes a column, every variable a row, so n-way differences are visible at a glance.
```

## Merging Install + Quick start, requirement stated once

Before (requirement repeated in hero subtitle, an install note, and a separate quick-start callout). After — one merged section, one `> [!IMPORTANT]` callout:

```markdown
## 📦 Install & run

> [!IMPORTANT]
> envprism runs on **[Bun](https://bun.sh/)** 1.3+, not Node. The TUI links a native core via `bun:ffi`, so `npx envprism` will **not** work — [install Bun](https://bun.sh/) first.

​`bash
bun add -g envprism     # install globally
bunx envprism           # …or run without installing
​`
```

## Worked before/after — envprism

The method was proven on the [envprism](https://github.com/TitusKirch/envprism) README: **~194 → ~98 visible lines**, zero information lost.

What moved where:

| Original (visible)                                                | Action                   | New home                                                                 |
| :---------------------------------------------------------------- | :----------------------- | :----------------------------------------------------------------------- |
| ~25-bullet feature wall (regexes, every keybinding, theme keys)   | trimmed to ~8 highlights | full categorized list folded into `<details>Full feature list</details>` |
| 5 large config/option tables + theme-key list                     | collapsed                | `<details>All configuration options</details>`, tables copied verbatim   |
| Separate `Installation` and `Quick start` sections                | merged                   | one `📦 Install & run`                                                   |
| "needs Bun / `npx` won't work" stated 3× (hero, install, callout) | deduped                  | one `> [!IMPORTANT]` callout in Install & run                            |
| "round-trip preserving" claim repeated                            | deduped                  | once in the hook, once on the relevant detail bullet                     |
| 3-paragraph Why section                                           | tightened                | 2 paragraphs, voice intact                                               |

Left untouched: hero block, badges, demo GIF, links, license/author line, every table's contents.

## Config

**This skill owns no config section.** It reads one key another section already owns, and only to decide whether `docs/` may be offered as a destination for cut detail:

| Key    | Use                                                                                                    |
| :----- | :----------------------------------------------------------------------------------------------------- |
| `docs` | `false` → the repo has docs turned off; never offer "move to `docs/`". Absent or an object → offer it. |

```bash
# $resolved comes from the resolver — see "Reading the config" in this file.
# `// empty` would collapse `false` into "absent" — the one value that matters here.
docs=$(printf '%s' "$resolved" | jq -er '.docs | select(. != null) | tostring' 2>/dev/null) || docs=
[ "$docs" = "false" ] && offer_docs=no || offer_docs=yes
```

Reading the **resolved** config is what makes this correct under a profile: a repo whose `ci` profile sets `docs: false` disables the destination only in that context, and the raw file would never show it.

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

## Common mistakes

- ❌ Deleting a "minor" feature bullet instead of folding it into the details superset.
- ❌ Editing a default/flag value while "cleaning up" a table.
- ❌ Reformatting the README with oxfmt when the repo excludes it — it reflows the centered hero and `<details>` into broken markup.
- ❌ Moving detail into `docs/` without being asked.
- ❌ Over-compacting an already-lean README just to hit the line target.
