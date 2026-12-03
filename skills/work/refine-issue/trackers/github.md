# Tracker — GitHub (`gh`)

The **GitHub** branch of `refine-issue` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `github`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

- **Read** — `gh issue view <n> --json title,body,comments,labels,createdAt,url` for the brief; the comments are part of it, judged by **Author authority** in `REFERENCE.md`.
- **Candidates** — the negative label search in **Finding the candidates** (`REFERENCE.md`); `gh label list` (via the cache) resolves what the lifecycle strings actually are.
- **Duplicates** — `gh search issues --repo <owner>/<repo> --state open`.
- **Write** — `gh issue edit <n> --body-file <tmp>`, once, after confirmation or under the autonomous mode's standing approval. It replaces the whole body, so it is **bound to the revision read**: `gh issue view <n> --json body` re-read right before it and compared byte for byte, nothing written where the body moved, and `userContentEdits` read afterwards to show the revision before the run's own is the one it read (**Bound to the revision it was built from** in `REFERENCE.md`). The labels stay for the human: `gh issue edit <n> --add-label "<ready>" --remove-label "<needsTriage>"` is printed, never run — the second flag only where the label is configured and the issue carries it (**Report output** in `REFERENCE.md`).
