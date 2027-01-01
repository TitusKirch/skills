<!-- config:body -->

### Reading the config

[The resolver](templates/resolve-config.sh) reads optional HEAD `.tituskirch-skills.{json,yaml,yml}` or confirmed private config. Reject repo tools. For recorded choices or refusals export `TITUSKIRCH_PROJECT_TOOL` (verified absolute installed setup `project-store.py`). Recheck `--project` before I/O. Hold missing, changed or unconfirmed bindings.

- **Shared work helpers** export `TITUSKIRCH_RUNTIME_SCOPES` (extra absolute roots by line), then set and export `TITUSKIRCH_RUNTIME_BINDINGS=$(sh "$skill/templates/resolve-config.sh" --bind) || exit`.
- **Standalone** `bindings=$(sh "$skill/templates/check-dependencies.sh" "$skill") || exit`. Add needed `--scope DIR`. Before use add `--recheck "$bindings"`.
- Keep `--optional KEY` plans separate (`--candidate "$value"` for choices). Recheck same flags. Honor fallbacks.

```sh
skill=/absolute/path/to/this/skill
resolve_config() { sh "$skill/templates/resolve-config.sh" "$@"; }

# Resolve all keys as JSON.
resolved=$(resolve_config) || exit
[ -n "$resolved" ] || resolved='{}'
value=$(resolve_config --get section.key --default 'the default') || exit
attended=$(resolve_config --attended) || exit
```

Only missing/null keys default. Arrays print linewise. Pin `--repo DIR --revision REV --committed-only`. Only setup migrates (`--document`). `--detect` advises. `--explain` lists sources and holds. Honor refusals. Run `--check ACTION` per scope including `write` for mutations. On failure or gaps stop, report cause and state.

### Attended or not

Only if asked, pass `TITUSKIRCH_SKILLS_UNATTENDED=1` through workers, retries and resumes. CI grants nothing. Unattended, announce plans. End previews. Allow only clear Git-restorable edits in scope, dependency-file updates and staging or committing named changes. Exclude foreign staged or shared work, ref deletion, destruction, rewrites and tracker writes. Report questions. Skip unapproved actions without queuing.

Check grants per action, scope and target. Standing grants require pushed policy. Personal grants never transfer. Recheck target and revision approval before push and handoff. Authorize escalation separately. Only humans merge to default or release.
