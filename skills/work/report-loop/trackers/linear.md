# Tracker — Linear (MCP)

The **Linear** branch of `report-loop` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `linear`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

**The MCP shows an issue's current labels and state, not their history.** So on Linear the label-based metrics — verdicts by label, escalation sources, the elapsed spans, accepted and shipped by event time — are **not recorded** for this tracker, and the report says so in its lead rather than reading them off the current state. What the comments carry is still counted.

- **Issues in scope** — `list_issues` for `work.linear.team` (plus `work.labels.repo` where it is a string), with `updatedAt` from `start`, every page: follow `cursor` while `hasNextPage` is true. A call that fails, or returns no `issues` list, ends the read as **unreadable** past that page — never as the end of the list.
- **Rounds** — the round definition here is **one verdict comment written by the review loop**: `list_comments` for the issue, the comments opening with `AI review —`, dated by `createdAt`. The GitHub pull request attached to the issue is read **as well**, whatever `work.feedback` says today, since a verdict may sit on either (**Where verdicts are read** in `REFERENCE.md`) — read as `trackers/github.md` reads a bound pull request, and only where `review-issue`'s binding of an attached pull request holds; an attachment it would refuse leaves that issue's verdicts unreadable.
- **Verdicts** — the category is read from the verdict comment's **fixed opening** only — `AI review — accepted`, `— changes requested`, `— needs human`, `— blocked` — never from the prose after it. A comment whose opening is none of these is a verdict of unknown category.
- **Findings** — the findings record of those comments, or their finding lines, as everywhere (**Findings by kind** in `REFERENCE.md`).
- **Accepted, shipped** — not recorded: the MCP gives no time for the move into `states.accepted` or `states.done`. The report counts the issues **in** each state now only in the drill-down, never as the period's count.
- **Authority** — a workspace member is authorized; a guest (`isGuest: true`, a second `get_user` call), an OAuth app outside `trustedBots`, and a comment with no workspace author are not. A thread synced from another channel carries that channel's trust.
- **Drill-down** — `get_issue` names each issue, and only when the drill-down was asked for.
