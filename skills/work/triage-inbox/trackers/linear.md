# Tracker — Linear (MCP)

The **Linear** branch of `triage-inbox` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `linear`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

- **Inbox** — `list_issues` for `work.linear.team` (plus `work.labels.repo` where it is a string), open states only, with the lifecycle labels excluded and every page read (`hasNextPage`) before the cap is applied. Newest first is `createdAt` descending.
- **Read** — `get_issue` for the description, `list_comments` for the discussion: `get_issue` does not include it.
- **Authorship** — the issue's creator, judged by Linear's rule in **Author authority**: a workspace member is authorized, a guest (`isGuest: true`, a second `get_user` call) and an OAuth app outside `trustedBots` are not, and a comment with no workspace author is not. The MCP shows no per-revision editor of a title or a description, so an issue whose `updatedAt` follows a change of either that it cannot attribute is reported with its editors unknown — the route is adoption. A thread synced from another channel carries that channel's trust.
- **Run account** — `get_user` with `me`, once per run.
- **Earlier assessment** — `list_comments`, then the comment whose body opens with the marker **and** whose author is the run account.
- **Duplicates** — `list_issues` for the team with the issue's key terms as `query`, then read the matches; **already solved** — `git log --since` and the forge's merged pull requests, where the repo has a forge.
- **Post** — `save_comment` with the issue's id for a new assessment, and with the earlier comment's `id` to update it in place. Never `save_issue`, which is the call that would reach labels, state or the description.
