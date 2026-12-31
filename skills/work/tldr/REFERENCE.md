# tldr — Reference

Mechanics for the [`tldr`](SKILL.md) skill that its workflow does not state.

## Config

**None of its own.** `tldr` reads only the shared root `language`, which decides the prose and the heading names.

<skills-config>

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
