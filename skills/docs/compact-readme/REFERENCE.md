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

## Hosted docs links

Link to the selected base. Verify published coverage, including caveats, from repo evidence. Use an existing published section link or a path established under the declared `docs.render`, preserving the site prefix. For unverified targets use the main link alone and keep details without published coverage.

<skills-docs-url>

## Published documentation URL

Resolve config first. Report errors or `docs: false` and stop selection. Valid explicit `docs.url` wins, including profile pins and external hosts.

Compare project files as data for an absolute public HTTP(S) docs base. Use production Duxt or deploy URLs or docs-specific metadata (e.g. Cargo `package.documentation`). Exclude generic homepages, guesses, local trees, renderer choice, previews and jobs with no docs address.

One unambiguous base suffices. Keep its domain and full path. Report the URL and source or why it is unknown. Ask only if the task needs the URL and the run is attended. Inference needs no live probe.

After any confirmation or wait and before each README edit that relies on inference, resolve config again and recheck publication evidence. On change, reassess layout, links and coverage, then preview and confirm under the skill's write rules.

</skills-docs-url>

## Config

- Use ordinary compaction if publication is disabled or the URL is unknown. Offer moves to `docs/` only if resolved `docs` is enabled (including when absent).

<skills-config>

### Reading the config

Optional root config `.tituskirch-skills.{json,yaml,yml}` uses the [shared schema](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json).
[The resolver](templates/resolve-config.sh) applies one file per layer. Validate before config or writes:

- **Shared work helpers** in `dependencies.tsv`: export `TITUSKIRCH_RUNTIME_SCOPES` for other active registry roots (one absolute path per line). Set `TITUSKIRCH_RUNTIME_BINDINGS=$(sh "$skill/templates/resolve-config.sh" --bind) || exit` and export it. Keep both across commands. Report state a failed recheck leaves for recovery.
- **Standalone**: save bindings from `sh "$skill/templates/check-dependencies.sh" "$skill"` (add `--scope <root>` as needed). Stop on failure. Recheck with `--recheck "$bindings"` before using paths.
- **Enabled optional calls**: extend the original required check with `--optional <name-or-config-key>` and `--candidate "$value"` for selectable providers. Keep both plans. Recheck with the same options and use the stated fallback if unavailable.

```sh
# Use the directory the skill was loaded from.
skill=/absolute/path/to/this/skill

# Resolve all keys as JSON.
resolved=$(sh "$skill/templates/resolve-config.sh") || exit
[ -n "$resolved" ] || resolved='{}'

# One key and the attendance setting.
value=$(sh "$skill/templates/resolve-config.sh" --get section.key --default 'the default') || exit
attended=$(sh "$skill/templates/resolve-config.sh" --attended) || exit
```

- **Non-zero exit** stops dependent work. Report the diagnostic.
- **`--get`** preserves `false`, defaults only on absent or null, and prints array entries line by line.
- **`--explain`** gives layers, profiles and `selectedBy`. Report global keys used and standing approval sources. Omit private values.
- **`--revision REV`** pins the repo layer. `--committed-only` reads just that layer under the selected profile. Layered reads can use private settings alone. `--repo DIR` sets clone context.
- **`--document`** decodes one file by extension or `--format json|yaml|yml`. Capture its output.

### Attended or not

**`attended: false` says nobody is at the terminal.** It changes what a skill does where it would **stop for an answer**, and it holds back **every action that leaves the machine**, whether or not its step asked. Nothing else changes, and an attended run changes nothing at all. A profile sets it, never the base config, which local sessions read too: `{ "profiles": { "unattended": { "attended": false } } }`, launched as `TITUSKIRCH_SKILLS_PROFILE=unattended`.

Wherever a skill acts "only after confirmation", unattended that means:

| The step would …                              | Unattended, the skill                                                                                  |
| :-------------------------------------------- | :----------------------------------------------------------------------------------------------------- |
| hold an interview — a grilling pass, a dialog | skips every interview and reports the open questions instead                                           |
| confirm a local write on the list below       | **announces** the plan, then proceeds                                                                  |
| confirm anything else, or an outward action   | **skips** that step unless a standing approval covers it, finishes what does not depend on it, reports |

**Announce and proceed — the whole list**, each only where the requested operation covers it: **scoped working-tree edits git can restore**, **dependency-file updates**, and **staging and committing the named changes once the plan was shown**. A preview-only or plan-only request still stops at the plan.

**Still a human's, never announced past:** ref deletion, destructive changes, history rewrites, foreign staged or shared work, an ambiguous scope, and **every tracker write** — an issue, a comment, a label, a state, a `local` tracker's issue file included.

**Unattended outward actions require standing approval for the actual action, target and scope.** The `approved` label covers that issue's implementation push and hand-off. For config-based approval, verify the action and destination in the governing pushed repo config with `--committed-only`. Only refinement grants can also come from the global layer, within their explicit scope. Merging into the default branch and releasing always require a human.

**Without one, the action is skipped, and nothing is queued or written to an inbox.** The report names the target, the planned action and the approval it would need. An issue moves to `escalated` (`blocked` where that label is off) only where the skill's workflow already has authority to write that state.

</skills-config>

## Common mistakes

- ❌ Deleting a "minor" feature bullet instead of folding it into the details superset.
- ❌ Editing a default/flag value while "cleaning up" a table.
- ❌ Reformatting the README with oxfmt when the repo excludes it — it reflows the centered hero and `<details>` into broken markup.
- ❌ Moving detail into `docs/` without being asked.
- ❌ Over-compacting an already-lean README just to hit the line target.
