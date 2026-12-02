# Tracker — GitHub (`gh`)

The **GitHub** branch of `work-review` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `github`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

Every write is a label move, and they mirror the implement loop's own **Tracker — GitHub (`gh`)** recipe — `gh issue edit <n> --add-label … --remove-label …`, with `--add-assignee` on the lease and `--remove-assignee` where the reconcile drops it. Which labels those are, and which the review never writes, is **What the review writes** in `REFERENCE.md`.

**Approved revision** — what the requirements are when the body was edited after the label (**Author authority** in `REFERENCE.md`). The label event is the approval; the edit history says what the body was then — where it can be shown in full:

```bash
# approved-revision:begin
# $n is the issue number, $label the label that opened it for the loop (ready, or
# changes-requested on a re-work). Prints one JSON verdict.
approved_revision() {
  # 1. The approval: who set the label last, and when. The label events are merged over ALL
  #    pages first — with --paginate a filter runs once per page, so a `last` inside it is
  #    the last of each page, not of the issue. A label that was taken off again approves
  #    nothing.
  approval=$(gh api "repos/{owner}/{repo}/issues/$n/timeline" --paginate \
    --jq ".[] | select((.event == \"labeled\" or .event == \"unlabeled\") and .label.name == \"$label\")
          | {event, login: .actor.login, id: .actor.id, at: .created_at}" |
    jq -sc 'sort_by(.at) | last // {} | if .event == "labeled" then {login, id, at} else empty end') || return 1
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

`$label` is the label that opened the issue for the implement loop (`ready`, or `changes-requested` on a re-work). The verdict is the implement loop's own: `current` → the body is the requirement; `revision` → `text` is, plus what authorized editors changed in `later`, each revision judged by its own editor; `unreadable` → `needs human`, never a review against the newer text; `none` → nothing was approved. A failed read of either call is not a verdict.
