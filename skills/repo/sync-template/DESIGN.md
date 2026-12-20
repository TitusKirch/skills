# sync-template — Design

Repos generated from `TitusKirch/scaffold` drift as the template evolves. Scaffold has no generated-repo updater, so Git computes the delta and merges it against local files. The skill judges each change. The supported Git floor is the first version that can name the cache with an absolute Git directory. Later Git versions keep that capability.

## Decisions

- Sync belongs with repo upkeep because it changes the consuming repo. A disposable bare cache keeps the template's refs and objects outside that repo. A preview owns its capture even when multiple worktrees share the cache. Reading the same copies for merges and input checks prevents a second live read from capturing an edit the preview never saw.
- Matching kind, mode and bytes matter for renames and already-applied items. Even an unmodified rename needs a destination check because a merge of identical template versions could otherwise leave a different destination looking applied.
- A template path is the unit a maintainer can recognize across runs. A hunk would change as upstream rewrites it. Raise a keep when its reason may have lapsed, since holding a needed change is silent drift.
- The baseline advances only after every item has an outcome. Keeping it on partial completion preserves outstanding changes and lets retries recognize already-applied work.
- The former choice to keep the record in base config was superseded by [ADR-0064](https://github.com/TitusKirch/skills/blob/main/docs/99.adr/0064-commit-generated-records-beside-preferences.md). Config changes go to setup. The template supplies neither local preferences nor repository history.
- Replacing a regular file by rename preserves hard-linked copies. Respect its current access bits and stop at linked parents, which may lead outside the intended tree.

## Consequences

Adoption requires a maintainer who knows the starting release. Sync requires a fresh template fetch. Integration into scheduled maintenance needs its own decision about ordering and conflicts.
