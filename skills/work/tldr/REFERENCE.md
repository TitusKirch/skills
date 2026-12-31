# tldr — Reference

Mechanics for the [`tldr`](SKILL.md) skill that its workflow does not state.

## Config

**None of its own.** `tldr` reads only the shared root `language`, which decides the prose and the heading names.

<skills-config>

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

</skills-config>

## Pre-approved reads

Only the reads that cannot write are pre-approved: `git --no-optional-locks status` (a plain `git status` refreshes the index's stat cache, which is a write to `.git/index`), `git rev-parse`, and `git diff --stat` as that one exact command. `git log` and any other `git diff` ask, because both take `--output=<file>` and write there.

## Relationship to the siblings

A summary is terminal text for the human in this session, who still knows the topic. It calls none of these skills, and none of them calls it.

| Skill           | Relationship                                                                                                                |
| :-------------- | :-------------------------------------------------------------------------------------------------------------------------- |
| `catch-up`      | **Different reader.** For a person who has **lost the topic** and needs the goal, the state and what waits on them.         |
| `handoff`       | **Different reader, different artifact.** A **committed document** for **another agent**, deleted when the work lands.      |
| `pull-request`  | **Different input.** Composed from a **branch's commits** for the forge. Most of a **conversation** never becomes a commit. |
| `atomic-commit` | **Adjacent, not overlapping.** Turns the same working diff into commits. A commit message is not a summary of the session.  |
