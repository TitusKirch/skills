# Tracker — Linear (MCP)

The **Linear** branch of `refine-issue` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `linear`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

Server name varies (`mcp__claude_ai_Linear__*`, `mcp__linear__*`, …) — discover the tools at runtime, do not hardcode.

- **Pick the server by workspace, not by name.** Several Linear servers can be reachable at once, one per workspace, and a team key such as `ENG` is unique only inside its workspace. Resolve `work.linear.workspace`, falling back to `issue.linear.workspace`. **Set** → call `get_workspace` on every reachable Linear server and use the one whose `url` key (`https://linear.app/<key>`) or `id` equals it; a server that cannot answer counts as no match. None matches → stop and report the configured workspace next to every connected one, never fall back to another server. **Unset** → exactly one Linear server may be reachable; more than one → stop and ask for `linear.workspace` to be set. Every later call goes to that one server, and its workspace `id` keys the catalog cache (**Catalog cache** in `REFERENCE.md`).
- **Repo scope** — `work.labels.repo` says which issues of the team are this repo's. `false` is only for a single-repo team; absent is a config error to report, never a licence to read another repo's backlog.
- **Read** — `get_issue` for the issue, `list_comments` for the discussion. `list_comments` returns only `{id, name}` per author, so the guest check is a second call (**Author authority** in `REFERENCE.md`).
- **Candidates / duplicates** — `list_issues` by team (`work.linear.team`) plus `work.labels.repo`, with the lifecycle labels excluded; the candidate list follows the `cursor` while `hasNextPage` is true.
- **Write** — `save_issue` with the issue's `id` and the block as an append `patch`, which the server applies to the description as it stands. A full `description` replaces the whole body: allowed attended, after confirmation. **The autonomous mode writes only through the append `patch`**; on a server that offers none it prints the pending write, standing approval or not. Either way the write is bound to the revision read: `get_issue` re-read right before it and the description compared, nothing written where it moved, and the description read back afterwards (**Bound to the revision it was built from** in `REFERENCE.md`). **Never** together with a label or a workflow state.
- **Refinement states** — each write of **The refinement states** (`REFERENCE.md`) is one `save_issue` with the issue's `id` and `addLabels` / `removeLabels` for these labels only, each where that state is configured — never `labels`, which replaces the whole set, never the description, never a workflow state — read back with `get_issue`:

  | Write                              | Arguments                                                                                                  |
  | :--------------------------------- | :--------------------------------------------------------------------------------------------------------- |
  | claim                              | `addLabels` `refining`; on a second pass also `removeLabels` `awaitingApproval`                            |
  | record                             | `addLabels` `awaitingApproval`, `removeLabels` `refining`                                                  |
  | record of an **attended** pass     | the same, with the marker in that `removeLabels` too, only where it is configured and the issue carries it |
  | way back, the inverse of the claim | `removeLabels` `refining`; `addLabels` `awaitingApproval` only where the claim replaced it                 |

  A claim's age comes from the issue's history where the server exposes it; where it does not, the claim is never stale.

- **The approved label stays the human's** — adding it and removing `needsTriage` and `awaitingApproval`, each where configured and carried, is reported as one `save_issue` with `addLabels` and `removeLabels`, never run. Labels are team-scoped, so `work.labels.needsTriage` names a label of the configured team.
