# Tracker — GitHub (`gh`)

The **GitHub** branch of `triage-inbox` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `github`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

- **Inbox** — `inbox_page` below, walked by `walk_inbox` (**The inbox** in `REFERENCE.md`): every open issue, 100 to a page, newest first, by GraphQL cursor, with the lifecycle exclusion applied locally over the **resolved** `work.labels.*` strings (`$lifecycle`, a JSON array). A GraphQL cursor names a position in the order, not an offset, so a page resumed in a later run starts where the earlier one stopped even after new issues arrived. Never `gh issue list --repo "$qualified" --search`, which the search API stops at 1000 results, and never one listing with a limit in front of the inbox.

  ```bash
  # inbox-page:begin
  # inbox_page <cursor>: one page of open issues outside the lifecycle, newest first, in the shape
  # walk_inbox reads; "" is the newest page. Each issue carries its revision anchor. Non-zero
  # where the read failed or did not return a page: the read is kept apart from the pipe into
  # jq, whose status would otherwise be the only one left, and empty output is no page.
  inbox_page() {
    ip_raw=$(gh api --hostname "$host" graphql -F o="${repository%%/*}" -F r="${repository#*/}" ${1:+-f "after=$1"} -f query='
      query($o: String!, $r: String!, $after: String) {
        repository(owner: $o, name: $r) {
          issues(states: OPEN, first: 100, after: $after, orderBy: {field: CREATED_AT, direction: DESC}) {
            pageInfo { hasNextPage endCursor }
            nodes {
              number title body createdAt lastEditedAt author { login }
              labels(first: 100) { nodes { name } }
              userContentEdits(first: 1) { totalCount }
              timelineItems(itemTypes: [RENAMED_TITLE_EVENT], last: 1) {
                totalCount nodes { ... on RenamedTitleEvent { createdAt } }
              }
            }
          }
        }
      }' --jq '.data.repository.issues') || return 1
    printf '%s' "$ip_raw" | jq -se 'length == 1 and (.[0] | type == "object"
      and (.nodes | type == "array") and (.pageInfo | type == "object"))' > /dev/null 2>&1 ||
      return 1
    printf '%s' "$ip_raw" | jq -c --argjson lc "$lifecycle" '
      def is($l): test("\\A\\Q\($l | split("\\E") | join("\\E\\\\E\\Q"))\\E\\z"; "i"); # GitHub ignores case
      {
        next: (if .pageInfo.hasNextPage then .pageInfo.endCursor else null end),
        issues: [.nodes[] | [.labels.nodes[].name] as $l | select(any($l[]; any(is($lc[]); .)) | not) | {
          number, title, body, createdAt, author: .author.login, labels: $l,
          anchor: "body:\(.userContentEdits.totalCount)@\(.lastEditedAt // "none");title:\(.timelineItems.totalCount)@\(.timelineItems.nodes[0].createdAt // "none")"
        }]}'
  }
  # inbox-page:end
  ```

- **The revision** — `revision "$title" "$body" "$anchor"` with the page's `anchor`: how many times the body was edited and when last (`userContentEdits`, `lastEditedAt`), and how many times the issue was retitled and when last (`RenamedTitleEvent`). Every edit adds to a count and moves a time, so an edit that is undone afterwards still leaves a new revision. A read that fails gives `unknown` (**The revision an assessment is bound to** in `REFERENCE.md`).
- **Read** — `gh issue view --repo "$qualified" <n> --json title,body,author,createdAt,comments,labels,url` for the issue and its comments. The comments carry each author's login; the immutable id the authority rule matches on comes from the REST comment payload (`user.id`), read in the same call that finds the earlier assessment below. That payload's `id` and `body` are what `comment_print` takes, for a hold caused by a comment and for checking one ([the ledger](../REFERENCE.md#the-ledger)).
- **Authorship** — the issue's author, every editor of the body since, over all pages of `userContentEdits` (the same GraphQL read `implement-issue`'s GitHub recipe uses for the approved revision), and every actor of a `renamed` event on the issue's timeline (`gh api --hostname "$host" "repos/$repository/issues/<n>/timeline" --paginate`) — a retitle is an edit of the revision. Each login's standing is `gh api --hostname "$host" "repos/$repository/collaborators/$login/permission"` (`admin`, `maintain`, `write`), or a `trustedBots` id. An edit with no `editor` is an unknown editor — the route is adoption.
- **Run account** — `gh api --hostname "$host" user` (its `login` and `id`), read once per run: the account an assessment is posted as and the one an earlier assessment must carry.
- **Earlier assessment** — `gh api --hostname "$host" "repos/$repository/issues/<n>/comments" --paginate`, then the comment whose body opens with the marker **and** whose `user.id` is the run account's id. Its `id` is what an update edits.
- **Duplicates** — `gh issue list --repo "$qualified" --state open --search <query>`; **already solved** — `git log --since` and `gh pr list --repo "$qualified" --state merged`, as `REFERENCE.md` shows.
- **Post** — a new assessment: `gh issue comment --repo "$qualified" <n> --body-file <tmp>`. An update in place: `gh api --hostname "$host" --method PATCH "repos/$repository/issues/comments/<comment-id>" -F body=@<tmp>`. Read the resulting comment back through the pinned comments endpoint. Both are tracker writes: they ask, run only under `triageInbox.comment: true`, and touch nothing but that one comment — never `gh issue edit`, which is the call that would reach labels or the body.
