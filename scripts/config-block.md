<!-- config:body -->

### Reading the config

[The resolver](templates/resolve-config.sh) reads optional HEAD `.tituskirch-skills.{json,yaml,yml}` or confirmed private config. Reject repo tools. For recorded choices, even refusal, export `TITUSKIRCH_PROJECT_TOOL` (verified absolute installed setup `project-store.py`). All callers recheck `--project` before I/O. Hold missing, changed or unconfirmed bindings.

- **Shared work helpers** export `TITUSKIRCH_RUNTIME_SCOPES` (extra absolute roots by line), then set and export `TITUSKIRCH_RUNTIME_BINDINGS=$(sh "$skill/templates/resolve-config.sh" --bind) || exit`.
- **Standalone** `bindings=$(sh "$skill/templates/check-dependencies.sh" "$skill") || exit`. Add needed `--scope DIR`. Repeat with `--recheck "$bindings"` before use.
- Keep separate `--optional KEY` plans (`--candidate "$value"` for choices). Recheck identical flags. Honor fallbacks.

```sh
skill=/path/to/skill
resolve_config() { sh "$skill/templates/resolve-config.sh" "$@"; }
# Resolve all keys as JSON.
resolved=$(resolve_config) || exit
[ -n "$resolved" ] || resolved='{}'
attended=$(resolve_config --attended) || exit
```

`--get KEY --default VALUE` defaults only absent/null keys. Arrays print linewise. Pin `--repo DIR --revision REV --committed-only`. Only setup migrates (`--document`). `--detect` advises. `--explain` lists sources and holds. Honor refusals. Run `--check ACTION` per scope including `write` for mutations. Missing or failed checks stop affected work. Report cause and state.

### Attended or not

Only if asked, pass `TITUSKIRCH_SKILLS_UNATTENDED=1` through workers, retries and resumes. CI grants nothing. Unattended, announce plans. Stop previews there. Allow only clear scoped Git-restorable edits, dependency-file updates and staging or committing named changes. Exclude foreign staged or shared work, ref deletion, destruction, rewrites and tracker writes. Report questions. Skip unapproved actions without queuing.

Check grants per action, scope and target. Only pushed policy grants standing authority. Personal grants never transfer. Recheck destination and revision approval before push and handoff. Escalation needs separate authority. Humans alone merge to default and release.
