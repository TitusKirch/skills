# Tracker — Linear (MCP)

The **Linear** branch of `refine-issue` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `linear`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

Server name varies (`mcp__claude_ai_Linear__*`, `mcp__linear__*`, …) — discover the tools at runtime, do not hardcode.

- **Workspace** — resolve `work.linear.workspace`, then `issue.linear.workspace`. If set, call `get_workspace` on every reachable server. Require one matching `url` key or `id`. Unanswered calls give no match. If unset, require a single reachable server. On failure report configured and connected workspaces and stop. Use that server throughout and cache by workspace `id`.
- **Repo** — require `work.labels.repo` to identify one team label distinct from lifecycle labels and markers. Only single-repo teams can set `false` to omit this filter. A missing setting stops the run.
- **Read** — `get_issue` for the issue, `list_comments` for the discussion. `list_comments` returns only `{id, name}` per author, so the guest check is a second call (**Author authority** in `REFERENCE.md`).
- **Candidates / duplicates** — resolve `work.linear.team`, falling back to `issue.linear.team`. Require one matching team in the verified workspace. Use `list_issues` with that team and the repo filter, excluding lifecycle labels.
- **Write** — use the issue ID with `save_issue` and the native append `patch` where available. Otherwise, a full `description` replaces the body, which needs attended confirmation or autonomous replacement approval for this workspace under **The write and its approval** (`grant replace`). Follow **Bound to the revision it was built from** in `REFERENCE.md`. Re-read with `get_issue`, and for replacement read back available description-edit history through the same workspace connection. Write the body separately from labels and workflow state.
- **Refinement states** — each write of **The refinement states** (`REFERENCE.md`) is one `save_issue` with the issue's `id` and `addLabels` / `removeLabels` for these labels only, each where that state is configured — never `labels`, which replaces the whole set, never the description, never a workflow state — read back with `get_issue`:

  | Write                              | Arguments                                                                                             |
  | :--------------------------------- | :---------------------------------------------------------------------------------------------------- |
  | claim                              | `addLabels` `refining`; on a second pass also `removeLabels` `awaitingApproval`                       |
  | record                             | `addLabels` `awaitingApproval`, `removeLabels` `refining`                                             |
  | verified routed record             | add `awaitingApproval` with `removeLabels` for `refining` and `needsRefinement`. Omit disabled claim. |
  | record of an **attended** pass     | the same, with the marker in that `removeLabels` too, only where it is on and the issue carries it    |
  | way back, the inverse of the claim | `removeLabels` `refining`; `addLabels` `awaitingApproval` only where the claim replaced it            |

  A claim's age comes from the issue's history where the server exposes it; where it does not, the claim is never stale.

- **The approved label stays the human's** — adding it and removing `needsTriage` and `awaitingApproval`, each where on and carried, is reported as one `save_issue` with `addLabels` and `removeLabels`, never run. Labels are team-scoped, so verify `needs triage` on that team unless disabled.
