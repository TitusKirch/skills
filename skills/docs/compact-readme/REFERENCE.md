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

Resolve config first and stop URL selection on validation errors. If `docs: false`, report disabled and stop. A valid explicit `docs.url` wins, including profile pins, external hosts and split repositories.

With no override, inspect project-owned files as data for an absolute public HTTP(S) production docs base. Use a Duxt site's canonical URL, a URL tied to the production docs deploy job or docs-specific metadata such as Cargo's `package.documentation`. Generic homepages, repo-name guesses, local trees, renderer selection, previews and workflows without a docs address supply no base.

Compare all qualifying sources. One unambiguous base suffices. Preserve its domain and complete path. Report the URL and source, or why it is unknown (conflicting sources or insufficient evidence). Base inference needs no live probe. Ask only if the task requires a URL and the run is attended.

</skills-docs-url>

## Config

- Use ordinary compaction if publication is disabled or the URL is unknown. Offer moves to `docs/` only if resolved `docs` is enabled (including when absent).

<skills-config>

### Reading the config

The optional root config is `.tituskirch-skills.json`, `.tituskirch-skills.yaml` or `.tituskirch-skills.yml`.
The [shared schema](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json) applies to all formats.
[The resolver](templates/resolve-config.sh) checks its bundled interface and applies one file per layer.

Before config or writes, run `sh "$skill/templates/check-dependencies.sh" "$skill"` with any additional `--scope <root>`. Stop on failure. Save the required bindings. Recheck with `--recheck "$bindings"` before using their paths.
For each enabled optional call, extend the original required bindings, keeping them separate from the combined bindings.
Add `--optional <name-or-config-key>` and `--candidate "$value"` for an explicit setting. Recheck the combined bindings with the same options. Unavailable calls take their fallback. Skip disabled calls.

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

- **Stop on non-zero exit.** Report the resolver's diagnostic without using defaults.
- **`--get`** returns `false` as set, a default only for absent or null, and one array entry per line.
- **`--explain`** gives key layers, profiles and `selectedBy`. In plans and reports, name global keys used and standing approval sources. Omit private values.
- **`--revision REV`** pins the repo layer. `--committed-only` reads that layer under the selected profile. Without repo config, layered reads can still use private settings. `--repo DIR` supplies clone context.
- **`--document`** decodes one file without resolving layers. Keep its extension or pass `--format json|yaml|yml`. Capture output before passing it to flags.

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

**Unattended outward actions require standing approval for the actual action, target and scope.** The `approved` label covers that issue's implementation push and hand-off. For config-based approval, verify the action and destination in the governing pushed repo config with `--committed-only`. Only refinement grants can also come from the global layer, within their explicit scope. Merging into the default branch and releasing always require a human.

**Without one, the action is skipped, and nothing is queued or written to an inbox.** The report names the target, the planned action and the approval it would need. An issue moves to `escalated` (`blocked` where that label is off) only where the skill's workflow already has authority to write that state.

</skills-config>

## Common mistakes

- ❌ Deleting a "minor" feature bullet instead of folding it into the details superset.
- ❌ Editing a default/flag value while "cleaning up" a table.
- ❌ Reformatting the README with oxfmt when the repo excludes it — it reflows the centered hero and `<details>` into broken markup.
- ❌ Moving detail into `docs/` without being asked.
- ❌ Over-compacting an already-lean README just to hit the line target.
