# Tracker — GitHub (`gh`)

The **GitHub** branch of `report-loop` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `github`. Everything a run needs whatever its tracker stays in `REFERENCE.md`. Every call goes to the host this repo resolves (`forgeHost`, else the remote).

**Every read follows the same three rules**, the ones `review-issue`'s round count states: capture the response into a variable so a failed request is visible, run the filter in a **local** `jq` (`gh api` has no `--arg`, so a label string never becomes filter text), and accept only page arrays — `gh` prints an error body on stdout, which must never be read as zero events. A read that fails makes that issue **unreadable** for the metrics that rest on it (**Coverage** in `REFERENCE.md`).

- **Issues in scope** — every issue updated at or after `start`, open and closed, by GraphQL cursor; `filterBy.since` matches the issue's last update, so a lifecycle event inside the period always brings the issue in — and so does any ordinary ticket a maintainer closed. The list is candidates, never the touched count: the period's own filter is applied to the events, below, and a close only to a loop issue. Never `gh issue list --search`, which the search API stops at 1000 results.

  ```sh
  # One page; "" opens the first. Non-zero where the read failed or was not a page.
  issues_page() {
    ip_raw=$(gh api graphql -F o='{owner}' -F r='{repo}' -f since="$start" ${1:+-f "after=$1"} -f query='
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

- **Lifecycle events** — the issue's timeline, all pages, slurped locally. The `labeled` and `unlabeled` events carry the label, the time and the actor; `closed` carries `state_reason`, and `completed` inside the period is the **shipped** record — only where this timeline, or a verdict counted for the issue, shows the loop took part before it — any lifecycle label past `approved` added (**A close counts only on a loop issue** in `REFERENCE.md`); a close with no such record is not the loop's and is counted nowhere. A loop issue's close as `not_planned` is touched, never shipped.

  ```sh
  # $n the issue; $lc the resolved lifecycle strings as a JSON object {key: string}, false keys dropped.
  tl=$(gh api "repos/{owner}/{repo}/issues/$n/timeline?per_page=100" --paginate) || tl=
  [ -n "$tl" ] && printf '%s' "$tl" | jq -se --argjson lc "$lc" '
    if length > 0 and all(type == "array") then [.[][]
      | select(.event == "labeled" or .event == "unlabeled" or .event == "closed" or .event == "commented")
      | {event, at: .created_at, actor: (.actor.id // .user.id),
         key: (.label.name as $l | if $l then ($lc | to_entries | map(select(.value == $l)) | .[0].key) else null end),
         reason: .state_reason, body: (if .event == "commented" then .body else null end)}]
    else error("not a timeline") end'
  ```

- **Verdicts** — the comments and reviews that open with `AI review —`, read from **both** sources whatever `work.feedback` says today (**Where verdicts are read** in `REFERENCE.md`):
  - **the issue** — the `commented` events of the timeline above;
  - **the bound pull request** — in this repository (`head.repo.full_name` equal to `base.repo.full_name`), its head `ai/<n>-…` or `ai/queue/<n>-…` with the number delimited (`ai/30-` is not `ai/304-`), and its `base.ref` either `pr.base` or the head of a queue request — a pull request in this repository whose `head.ref` is that `ai/queue-…` branch and whose `base.ref` is `pr.base`, in any state. List the pull requests once per run with `gh api "repos/{owner}/{repo}/pulls?state=all&per_page=100" --paginate`, captured and slurped the same way, and match locally from that one list, queue requests included — the base before the count, so a request into another base never makes a bound one ambiguous. Then `gh api "repos/{owner}/{repo}/issues/<pr>/comments" --paginate` and `gh api "repos/{owner}/{repo}/pulls/<pr>/reviews" --paginate`. **Two or more bound pull requests are ambiguous**: that issue's verdicts are unreadable, never picked from one of them. None → the issue's comments alone.
  - A comment's time is its `created_at`. A formal review whose `user.id` and body equal a verdict comment's on the same pull request is that comment's copy and is dropped; any other review is dated by its `submitted_at`. Only verdicts inside the period are read for finding lines.
- **Authority** — a verdict's author is authorized with a repo permission of `admin`, `maintain` or `write` from `gh api "repos/{owner}/{repo}/collaborators/<login>/permission"`, or a `trustedBots` id matched on `user.id`. Read each login's permission once per run. A permission that cannot be read is not authority: the verdict is left out and counted as such.
- **Run records** — whatever record the loop writes for a run, read where it writes it and counted only where an authorized author wrote it. No record found is the common case and a result: the runtime and cost section says so.
- **Drill-down** — `gh issue view <n> --json number,url,state,stateReason,closedAt` names each issue, and only when the drill-down was asked for.
