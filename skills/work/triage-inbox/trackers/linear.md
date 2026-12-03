# Tracker — Linear (MCP)

The **Linear** branch of `triage-inbox` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `linear`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

- **Inbox** — `list_issues` for `work.linear.team` (plus `work.labels.repo` where it is a string), open states only, with the lifecycle labels excluded, newest first (`createdAt` descending). It is `walk_inbox`'s page (**The inbox** in `REFERENCE.md`) with Linear's own `cursor` as the cursor and `hasNextPage` deciding `next`: start from the cursor the last run left, run to the last page, wrap round to the first and stop where the walk began, saving the cursor of the page the cap stopped it in.
- **The revision** — the MCP shows no edit history of a title or a description, so the anchor is `unknown`: the id names the content only, and the assessment asks for a fresh adoption after the issue's latest change (**The revision an assessment is bound to** in `REFERENCE.md`).
- **Read** — `get_issue` for the description, `list_comments` for the discussion: `get_issue` does not include it. A comment's `id` and `body` are what `comment_print` takes for a hold ([the ledger](../REFERENCE.md#the-ledger)).
- **Authorship** — the issue's creator, judged by Linear's rule in **Author authority**: a workspace member is authorized, a guest (`isGuest: true`, a second `get_user` call) and an OAuth app outside `trustedBots` are not, and a comment with no workspace author is not. The MCP shows no per-revision editor of a title or a description, so an issue whose `updatedAt` follows a change of either that it cannot attribute is reported with its editors unknown — the route is adoption. A thread synced from another channel carries that channel's trust.
- **Run account** — `get_user` with `me`, once per run.
- **Earlier assessment** — `list_comments`, then the comment whose body opens with the marker **and** whose author is the run account.
- **Duplicates** — `list_issues` for the team with the issue's key terms as `query`, then read the matches; **already solved** — `git log --since` and the forge's merged pull requests, where the repo has a forge.
- **Post** — `save_comment` with the issue's id for a new assessment, and with the earlier comment's `id` to update it in place. Never `save_issue`, which is the call that would reach labels, state or the description.
