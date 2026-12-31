<!-- config:body -->

### Reading the config

[The resolver](templates/resolve-config.sh) reads optional root `.tituskirch-skills.{json,yaml,yml}` at HEAD or confirmed private config. Siblings are data only. See `update-tituskirch-skills` (Private project store).

Reject repo-selected tools. For any recorded choice, even refusal, export `TITUSKIRCH_PROJECT_TOOL` (verified absolute `project-store.py` under setup’s installed `templates`). All callers must recheck `--project` before I/O. Hold on missing, changed or unconfirmed bindings.

- **Shared work helpers** (`dependencies.tsv`) export `TITUSKIRCH_RUNTIME_SCOPES` (extra absolute registry roots, one per line), then set and export `TITUSKIRCH_RUNTIME_BINDINGS=$(sh "$skill/templates/resolve-config.sh" --bind) || exit`.
- **Standalone** `bindings=$(sh "$skill/templates/check-dependencies.sh" "$skill") || exit`. Add `--scope DIR` per extra root. Recheck with `--recheck "$bindings"` before use.
- For `--optional KEY` add `--candidate "$value"` if selectable. Keep both plans. Recheck with identical flags. Honor fallbacks.

```sh
skill=/absolute/path/to/this/skill
resolve_config() { sh "$skill/templates/resolve-config.sh" "$@"; }

# Resolve all keys as JSON.
resolved=$(resolve_config) || exit
[ -n "$resolved" ] || resolved='{}'
value=$(resolve_config --get section.key --default 'the default') || exit
attended=$(resolve_config --attended) || exit
```

`--get` defaults only absent/null keys. Arrays print linewise. `--detect` advises. Honor refusals. Ask only on material gaps. No pass without verification.

Pin policy with `--repo DIR --revision REV --committed-only`. Only setup migrates retired keys and decodes legacy files (`--document`).

`--explain` lists sources and holds. Check each scope first (`--check ACTION`, include `write` for mutations). Errors stop affected work. Report cause and state.

### Attended or not

Only when explicit, propagate `TITUSKIRCH_SKILLS_UNATTENDED=1` to workers, retries and resumes. CI grants nothing.

Unattended, announce the plan. Previews stop there. Allow only scoped Git-restorable edits, dependency-file updates and staging or committing named changes. Exclude ambiguity, foreign staged or shared work, ref deletion, destructive changes, history rewrites and tracker writes. Without an operator report questions and skip unapproved actions without queuing writes.

Check outward grants per action, target and scope. Enforce pushed policy separately. Only it grants standing authority. Private preferences grant none. Recheck approval against destination and revision before push and handoff. Personal grants never transfer. Escalation needs separate authority. Default-branch merges and releases require humans.
