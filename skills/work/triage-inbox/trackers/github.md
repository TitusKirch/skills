# Tracker — GitHub (`gh`)

The **GitHub** branch of `triage-inbox` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `github`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

- **Inbox** — the negative label search in **The inbox** (`REFERENCE.md`), built from the resolved lifecycle strings; `--limit 100`, and a list that comes back at exactly its limit may be a prefix.
- **Read** — `gh issue view <n> --json title,body,author,createdAt,comments,labels,url` for the issue and its comments. The comments carry each author's login; the immutable id the authority rule matches on comes from the REST comment payload (`user.id`), read in the same call that finds the earlier assessment below.
- **Authorship** — the body's author and every editor since, over all pages of `userContentEdits` (the same GraphQL read `work-implement`'s GitHub recipe uses for the approved revision). Each login's standing is `repos/{owner}/{repo}/collaborators/<login>/permission` (`admin`, `maintain`, `write`), or a `trustedBots` id. An edit with no `editor` is an unknown editor — the route is adoption.
- **Run account** — `gh api user` (its `login` and `id`), read once per run: the account an assessment is posted as and the one an earlier assessment must carry.
- **Earlier assessment** — `gh api "repos/{owner}/{repo}/issues/<n>/comments" --paginate`, then the comment whose body opens with the marker **and** whose `user.id` is the run account's id. Its `id` is what an update edits.
- **Duplicates** — `gh search issues --repo <owner>/<repo> --state open`; **already solved** — `git log --since` and `gh pr list --state merged`, as `REFERENCE.md` shows.
- **Post** — a new assessment: `gh issue comment <n> --body-file <tmp>`. An update in place: `gh api --method PATCH "repos/{owner}/{repo}/issues/comments/<comment-id>" -F body=@<tmp>`. Both are tracker writes: they ask, run only under `triageInbox.comment: true`, and touch nothing but that one comment — never `gh issue edit`, which is the call that would reach labels or the body.
