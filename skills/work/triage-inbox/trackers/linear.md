# Tracker — Linear (MCP)

The **Linear** branch of `triage-inbox` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `linear`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

- **Scope** — use the resolved `linear` mapping. Workspace and team fall back independently from `work.linear` to `issue.linear`. Require one matching `get_workspace` URL key or id across reachable servers, or exactly one server if unset. Resolve one team id there. Require a unique `work.labels.repo` label distinct from lifecycle and markers, or explicit `false` for a single-repo team. Verify this scope for named issues, duplicates and every write too. Stop on uncertainty.
- Page `list_issues` by cursor and `hasNextPage` for open scoped issues, newest created first, excluding lifecycle labels. A failed or missing page stops discovery. Search duplicates there by query. Check Git history and merged requests since filing.
- Use `get_issue` and all `list_comments` pages. Use comment ID and body for holds. Check creator, commenters and synced origins. Without edit history report unknown editors and anchor `unknown`. Require fresh adoption.
- Match markers by `get_user` self ID. Use `save_comment` by issue or existing comment ID. Never use `save_issue`.
