Canonical text mirrored into every skill that reads the config. `scripts/gen-skills.ts`
writes it inside each skill's `<skills-config>` element; `pnpm skills:check` fails if a copy
drifts. Edit it here, never in a skill.

Everything below is self-contained on purpose: a skill can be installed on its own, so it
must not link to another skill or to a file at the repo root.

<!-- config:body -->

### Reading the config

The consuming repo may commit `.tituskirch-skills.json` at its root. With no file, use detection and defaults. An explicitly named profile must exist. [`tituskirch-skills.schema.json`](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json) defines the keys and defaults.

Read through [`templates/resolve-config.sh`](templates/resolve-config.sh). It checks its bundled interface, applies the profile and resolves the config layers.

Before config or writes, run `sh "$skill/templates/check-dependencies.sh" "$skill"` with any other active client skill roots as repeatable `--scope <root>` arguments. Stop on failure. Keep the output in memory and use its provider paths. Repeat with `--recheck "$bindings"` before a dependent action. For an enabled optional call add `--optional <name-or-config-key>` and, for an explicit setting, `--candidate "$value"`. Unavailable optional branches take the stated fallback. Disabled branches need no check.

```sh
# Use the directory the skill was loaded from.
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
