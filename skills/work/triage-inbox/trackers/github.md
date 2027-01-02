# Tracker — GitHub

Apply [step 1](../SKILL.md#1-load-config--resolve-tracker) before intake. Commands show the CLI route.

- **Inbox** — walk every open issue by GraphQL cursor with local lifecycle exclusion. Search and bounded listings can truncate.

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

- Use the page anchor (body edits and retitles, including reversals), `unknown` on failure. Read `gh issue view --repo "$qualified" <n> --json title,body,author,createdAt,comments,labels,url`. Check author, every GraphQL `userContentEdits` editor and every `renamed` actor. Missing editor requires adoption.
- Use `gh api --hostname "$host"` with `--paginate` for timeline and issue comments. Check collaborator permissions. Use REST `user.id` for authority and marker ownership, comment ID and body for `comment_print`. Recheck the run account before posting.
- Search duplicates and fixes per REFERENCE. Post via `gh issue comment --repo "$qualified" <n> --body-file <tmp>` or PATCH `repos/$repository/issues/comments/<comment-id>` with `-F body=@<tmp>`. Confirm by rereading comments. Never edit the issue.
