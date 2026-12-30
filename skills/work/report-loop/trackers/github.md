# Tracker — GitHub (`gh`)

Apply [step 1](../SKILL.md#1-load-config--resolve-tracker) first. Use only `gh` at the verified repository and host.

Apply [coverage](../REFERENCE.md#coverage) across windows. Capture each response and exit status before local filtering. GitHub error bodies on stdout leave dependent metrics unknown.

- **Candidates** — page all issues updated since the earliest `start` by GraphQL cursor. Avoid search's 1000-result cap.

  ```sh
  # One page; "" opens the first. Non-zero where the read failed or was not a page.
  issues_page() {
    ip_raw=$(gh api --hostname "$host" graphql -F o="${repository%%/*}" -F r="${repository#*/}" -f since="$start" ${1:+-f "after=$1"} -f query='
      query($o: String!, $r: String!, $since: DateTime!, $after: String) {
        repository(owner: $o, name: $r) {
          issues(filterBy: {since: $since}, states: [OPEN, CLOSED], first: 100, after: $after) {
            pageInfo { hasNextPage endCursor }
            nodes { number }
          }
        }
      }' --jq '.data.repository.issues') || return 1
    printf '%s' "$ip_raw" | jq -se 'length == 1 and (.[0].nodes | type == "array")' > /dev/null 2>&1 || return 1
    printf '%s' "$ip_raw"
  }
  ```

- **History** — slurp all timeline pages locally. Resolve labels case-insensitively. A qualifying loop close touches the issue. Only `completed` also counts as shipped.

  ```sh
  # $n the issue; $lc the resolved lifecycle strings as a JSON object {key: string}, false keys dropped.
  tl=$(gh api --hostname "$host" "repos/$repository/issues/$n/timeline?per_page=100" --paginate) || tl=
  [ -n "$tl" ] && printf '%s' "$tl" | jq -se --argjson lc "$lc" '
    if length > 0 and all(type == "array") then [.[][]
      | select(.event == "labeled" or .event == "unlabeled" or .event == "closed" or .event == "commented")
      | {event, id: (.id | tostring), at: .created_at, actor: (.actor.id // .user.id),
         key: (.label.name as $l | if $l then ($lc | to_entries | map(select("\($l)\n\(.value)"
           | test("\\A(.*)\n\\1\\z"; "i"))) | .[0].key) else null end), # GitHub ignores case
         reason: .state_reason, body: (if .event == "commented" then .body else null end)}]
    else error("not a timeline") end'
  ```

- **Verdicts** — read `AI review —` comments and reviews on the issue (timeline) and its [bound request](../REFERENCE.md#where-verdicts-are-read) regardless of current feedback settings. Use `gh api --hostname "$host" "repos/$repository/<path>" --paginate` with these paths.
  - List `pulls?state=all&per_page=100` once. Match `head.repo.full_name == base.repo.full_name` in this repository, `ai/<n>-` prefix and `base.ref == pr.base` before checking uniqueness.
  - For the unique match read `issues/<pr>/comments` and `pulls/<pr>/reviews`. Use `created_at` on comments, `submitted_at` and verified `commit_id` on reviews.
- **Authority** — check `gh api --hostname "$host" "repos/$repository/collaborators/<login>/permission"`. Require write, maintain or admin for humans and approved `trustedBots` identity for bots. Unreadable permissions prove nothing.
- **Drill-down** — `gh issue view --repo "$qualified" <n> --json number,url,state,stateReason,closedAt`.
