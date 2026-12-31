<!-- config:body -->

### Reading the config

[The resolver](templates/resolve-config.sh) reads optional HEAD `.tituskirch-skills.{json,yaml,yml}` or confirmed private config. Reject repo tools. For recorded choices including refusal, export `TITUSKIRCH_PROJECT_TOOL` (verified absolute installed setup `project-store.py`). Recheck `--project` before all I/O, even in workers. Hold lost, changed or unconfirmed bindings.

- **Shared work helpers** — export `TITUSKIRCH_RUNTIME_SCOPES` (extra absolute registry roots by line), then `TITUSKIRCH_RUNTIME_BINDINGS=$(sh "$skill/templates/resolve-config.sh" --bind) || exit` and export it.
- **Standalone** — `bindings=$(sh "$skill/templates/check-dependencies.sh" "$skill") || exit` plus needed `--scope DIR` flags. Recheck with `--recheck "$bindings"` before use.
- Keep separate `--optional KEY` plans with `--candidate "$value"` for choices. Recheck identical flags. Honor fallbacks.

```sh
skill=/absolute/path/to/this/skill
resolve_config() { sh "$skill/templates/resolve-config.sh" "$@"; }

# Resolve all keys as JSON.
resolved=$(resolve_config) || exit
[ -n "$resolved" ] || resolved='{}'
value=$(resolve_config --get section.key --default 'the default') || exit
attended=$(resolve_config --attended) || exit
```

Only absent/null keys default. Arrays print by line. Pin `--repo DIR --revision REV --committed-only`. Only setup migrates (`--document`). `--detect` advises. `--explain` shows sources and holds. Repeat `--check ACTION` per scope including `write` for mutations. Honor refusals. Stop affected work on error and report diagnostics and state. Missing checks never pass.

### Attended or not

Propagate `TITUSKIRCH_SKILLS_UNATTENDED=1` across workers, retries and continuations only by explicit request. CI grants nothing. Announce unattended plans. End previews there. Unattended, allow only scoped Git-restorable edits, dependency-file updates and staging or committing named changes. Exclude ambiguous scope, foreign staged or shared work, ref deletion, destructive changes, rewrites and tracker writes. Report questions and skip unapproved actions without queuing.

Verify outward grants per action, scope and target. Only governing pushed policy grants standing authority. Personal grants never transfer. Recheck approval against destination and revision before push and handoff. Escalation needs separate authority. Humans alone merge to default and release.
