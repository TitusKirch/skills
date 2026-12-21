Source for `<skills-config>`. Run `pnpm skills:sync` after edits.

<!-- config:body -->

### Reading the config

Root config `.tituskirch-skills.{json,yaml,yml}` is optional. [The resolver](templates/resolve-config.sh) applies one file per layer using the [shared schema](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json). Validate before reading or writing:

- **Shared work helpers** in `dependencies.tsv`: export `TITUSKIRCH_RUNTIME_SCOPES` with any additional registry roots, one absolute path per line. Set `TITUSKIRCH_RUNTIME_BINDINGS=$(sh "$skill/templates/resolve-config.sh" --bind) || exit` and export it with the scopes across commands. Report state left by a failed recheck.
- **Standalone**: save bindings from `sh "$skill/templates/check-dependencies.sh" "$skill"` (add `--scope <root>` as needed). Stop on failure. Run `--recheck "$bindings"` before using paths.
- **Enabled optional calls**: use `--optional <name-or-config-key>` and, for selectable providers, `--candidate "$value"`. Keep the required and extended plans. Use the same options on recheck and the stated fallback if unavailable.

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
