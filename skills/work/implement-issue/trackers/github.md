# Tracker — GitHub (`gh`)

The **GitHub** branch of the work loop — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `github`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

- **Lifecycle** — labels are flat (`ai: approved` …); flip with `gh issue edit <n> --add-label <x> --remove-label <y>`, assign with `--add-assignee`.
- **Dependencies** — `blockedBy` / `parent`, GraphQL-only (see **Dependency ordering** in `REFERENCE.md`).
- **Mutex** — the `mutex: <group>` label convention (GitHub has no order-free relation); read straight off the labels `gh issue list --json …,labels` already returns, so it costs no extra call (**Parallel-batch mutex** in `REFERENCE.md`).
- **Eligible** — `gh issue list --state open --label … --limit 1000`: without `--limit` the list stops at 30 rows, and a list that comes back at exactly its limit may be a prefix (**Selection query** in `REFERENCE.md`). Priority via `work.priorityLabels`.
- **PR link** — `Closes #<n>` in the PR body links the PR to the issue, and auto-closes it on merge **into the default branch only**. With a non-default `pr.base` (e.g. `dev`) that merge fires neither, so the keyword is **traceability, not the route to `accepted`** (**Terminal `accepted`, and what `awaitingReview` / `reviewing` mean now** in `REFERENCE.md`).
- **Reconcile** — find an issue's pull request through the issue's timeline and bind it before using it (**Binding the pushed artifact** in `REFERENCE.md`). `closedByPullRequestsReferences` is **not** the lookup: it stays empty for a pull request merged into a non-default base.
- **Approved revision** — the three facts of **Which revision the label approved** in `REFERENCE.md`, read before the claim:

  ```bash
  # approved-revision:begin
  # $n is the issue number, $label the label that opened it for the loop (ready, or
  # changes-requested on a re-work). On an explicit re-run of a blocked issue, and in a review,
  # $label is the approved label and $rerun the changes-requested one. Prints one JSON verdict.
  approved_revision() {
    # 1. The approval: who set the label last, and when. The label events are merged over ALL
    #    pages first — with --paginate a filter runs once per page, so a `last` inside it is
    #    the last of each page, not of the issue. A label that was taken off again approves
    #    nothing — except on a re-run or in a review, where a claim took it off: there the
    #    last time either opening label was set is the approval.
    approval=$(gh api "repos/{owner}/{repo}/issues/$n/timeline" --paginate \
      --jq ".[] | select(.event == \"labeled\" or .event == \"unlabeled\")
            | {event, name: .label.name, login: .actor.login, id: .actor.id, at: .created_at}" |
      jq -sc --arg want "$label" --arg rerun "${rerun-}" '
        map(select(.name == $want or ($rerun != "" and .name == $rerun)))
        | if $rerun != "" then map(select(.event == "labeled")) else . end
        | sort_by(.at) | last // {} | if .event == "labeled" then {login, id, at} else empty end') || return 1
    [ -n "$approval" ] || { echo '{"approved":"none","why":"no standing label event for this label"}'; return 0; }

    # 2. Every revision of the body, over all pages. 100 is the page size, not the limit.
    history=$(gh api graphql --paginate -F o='{owner}' -F r='{repo}' -F n="$n" -f query='
      query($o: String!, $r: String!, $n: Int!, $endCursor: String) {
        repository(owner: $o, name: $r) { issue(number: $n) {
          body lastEditedAt
          userContentEdits(first: 100, after: $endCursor) {
            totalCount pageInfo { hasNextPage endCursor }
            nodes { editedAt deletedAt editor { login } diff }
          }
        } }
      }' --jq '.data.repository.issue' |
      jq -sc '{body: .[0].body, lastEditedAt: .[0].lastEditedAt, total: .[0].userContentEdits.totalCount,
               edits: (map(.userContentEdits.nodes) | add | sort_by(.editedAt) | reverse)}') || return 1

    # 3. The verdict. `diff` is documented as a summary of a change; it has been the whole text
    #    of a revision wherever it was looked at. So it is taken for the text only where that
    #    can be shown — the newest revision IS the body — and never where a revision is
    #    missing, deleted or empty. What cannot be shown is "unreadable", which is a stop.
    printf '%s' "$history" | jq -c --argjson approval "$approval" '
      . as $i
      | ($i.edits | map(select(.editedAt > $approval.at))) as $later
      | if $i.lastEditedAt == null or ($later | length) == 0 then
          {approved: "current", text: $i.body, approval: $approval, later: []}
        elif ($i.edits | length) != $i.total then
          {approved: "unreadable", why: "the edit history is incomplete: \($i.edits | length) of \($i.total) revisions", approval: $approval}
        elif $i.edits[0].deletedAt != null or $i.edits[0].diff != $i.body then
          {approved: "unreadable", why: "the edit history does not hold the revisions in full", approval: $approval}
        else
          ($i.edits | map(select(.editedAt <= $approval.at)) | first) as $was
          | if $was == null then
              {approved: "unreadable", why: "no revision from before the approval is on record", approval: $approval}
            elif $was.deletedAt != null or ($was.diff // "") == "" then
              {approved: "unreadable", why: "the approved revision was deleted or is empty", approval: $approval}
            else
              {approved: "revision", text: $was.diff, approval: $approval,
               later: ($later | reverse | map({at: .editedAt, editor: (.editor.login // null), deleted: (.deletedAt != null), text: .diff}))}
            end
        end'
  }
  approved_revision
  # approved-revision:end
  ```

  The verdict decides what the run works from:

  | `approved`   | What it means                                                                                                                                        | The run                                                                                                                                                                                                               |
  | :----------- | :--------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `current`    | Nobody edited the body after the label was set.                                                                                                      | Works from the body — once `approval.login` is settled by `repos/{owner}/{repo}/collaborators/<login>/permission`, as author authority says.                                                                          |
  | `revision`   | The body was edited after the label; `text` is the body as it was approved, `later` every revision since, in order.                                  | Works from `text`. Each entry of `later` is judged by **its own** editor: an authorized editor's revision adds what it changed against the one before, an entry with no `editor` or an unauthorized one adds nothing. |
  | `unreadable` | The approved text cannot be shown — the history is incomplete, summarised, or the revision was deleted.                                              | Stops: `escalated` with a comment saying which revision could not be read. Never from the newer text.                                                                                                                 |
  | `none`       | The label is not on record as standing — it was never set through an event, or was taken off again; on a re-run, neither opening label was ever set. | Not eligible; nothing was approved.                                                                                                                                                                                   |

  A failed read of either call is not a verdict: the function returns non-zero and the issue is left as it is.

- **Label sync** — if the repo mirrors labels to Linear, that is the **integration's** job; the agent writes only the GitHub side. Never double-write.
