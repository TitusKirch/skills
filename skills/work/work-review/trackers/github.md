# Tracker — GitHub (`gh`)

The **GitHub** branch of `work-review` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `github`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

Every write is a label move, and they mirror the implement loop's own **Tracker — GitHub (`gh`)** recipe — `gh issue edit <n> --add-label … --remove-label …`, with `--add-assignee` on the lease and `--remove-assignee` where the reconcile drops it. Which labels those are, and which the review never writes, is **What the review writes** in `REFERENCE.md`.

**Approved revision** — what the requirements are when the body was edited after the label (**Author authority** in `REFERENCE.md`). The label event is the approval; the edit history says what the body was then — where it can be shown in full:

```bash
# approved-revision:begin
# $n is the issue number, $label the label that opened it for the loop (ready, or
# changes-requested on a re-work). On an explicit re-run of a blocked issue, $label is the
# ready label and $rerun the changes-requested one. Prints one JSON verdict.
approved_revision() {
  # 1. The approval: who set the label last, and when. The label events are merged over ALL
  #    pages first — with --paginate a filter runs once per page, so a `last` inside it is
  #    the last of each page, not of the issue. A label that was taken off again approves
  #    nothing — except on a re-run, where the lease of the blocked run took it off: there
  #    the last time either opening label was set is the approval.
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

`$label` is the label that opened the issue for the implement loop (`ready`, or `changes-requested` on a re-work). The verdict is the implement loop's own: `current` → the body is the requirement; `revision` → `text` is, plus what authorized editors changed in `later`, each revision judged by its own editor; `unreadable` → `needs human`, never a review against the newer text; `none` → nothing was approved. A failed read of either call is not a verdict.

**Hint follow-ups** — the writes **Where hints go** in `REFERENCE.md` names, on a verdict settled as `done` and before its label lands, and only for a kind whose **checked** route (**The committed value is the approval** in `REFERENCE.md`) names them. **The two routes are two blocks: run exactly the one the kind's route names, and never both** — the `issue` block creates nothing in a collection, the `collect` block creates no issue. Each reads its whole destination over every page, writes, looks again and takes back its own write where a [concurrent review](REFERENCE.md#concurrent-reviews) landed the same id first. `$id` is the hint id, `$n` the source issue, `$sha` the full reviewed SHA. Each block prints one line — `created`, `linked` or `added` and the destination — and exits non-zero where a write did not land, which keeps the issue out of `done`.

The `issue` route — `$title` is the hint in a few words, `$line` its own verdict line, `$triage` the repo's `work.labels.needsTriage` where it names a label, else empty; never a lifecycle label:

```bash
# hint-followup-issue:begin
# Every OPEN issue whose body carries the id line, lowest number first, over every page. The REST
# list pages through all of them (gh issue list stops at its --limit) and carries pull requests
# too, which are dropped. The id is matched as a whole line of data, never as search text.
carrying() {
  gh api "repos/{owner}/{repo}/issues?state=open&per_page=100" --paginate \
    --jq '.[] | select(.pull_request == null) | {number, body: (.body // "")}' |
    jq -s -r --arg want "Hint id: $id" '
      map(select(.body | split("\n") | map(rtrimstr("\r")) | any(. == $want)))
      | sort_by(.number) | .[].number'
}
found=$(carrying) || exit 1
if [ -n "$found" ]; then
  echo "linked #$(printf '%s\n' "$found" | head -n 1)"
  exit 0
fi
url=$(gh issue create --title "$title" \
  --body "$(printf '%s\n\nFrom #%s at %s\n\nHint id: %s\n' "$line" "$n" "$sha" "$id")" \
  ${triage:+--label "$triage"}) || exit 1
mine=${url##*/}
# A concurrent review may have created the same id meanwhile: the lowest number survives.
found=$(carrying) || exit 1
keep=$(printf '%s\n' "$found" | head -n 1)
if [ -n "$keep" ] && [ "$keep" != "$mine" ]; then
  gh issue close "$mine" --reason "not planned" --comment "Duplicate of #$keep (hint id \`$id\`)." || exit 1
  echo "linked #$keep"
else
  echo "created #$mine"
fi
# hint-followup-issue:end
```

The `collect` route — `$c` is the collection the checked route names, `$entry` the hint's collection entry in the format **Where hints go** shows. The entry is a **comment** of its own on the collection, never an edit of its body: a comment is created whole, so a concurrent review's entry and a human's tick survive, where reading the body and writing it back would overwrite both:

```bash
# hint-followup-collect:begin
# The collection must be an open issue; anything else is "the missing collection" in
# REFERENCE.md, never a write.
state=$(gh issue view "$c" --json state --jq .state 2>/dev/null) || state=
[ "$state" = OPEN ] || { echo "collection #$c unusable: ${state:-not an issue}" >&2; exit 1; }
# Every comment on the collection holding this id's entry, checked or not, oldest first,
# over every page.
holding() {
  gh api "repos/{owner}/{repo}/issues/$c/comments?per_page=100" --paginate \
    --jq '.[] | {id, created_at, body: (.body // "")}' |
    jq -s -r --arg id "$id" '
      ["- [ ] `\($id)`", "- [x] `\($id)`", "- [X] `\($id)`"] as $heads
      | map(select(.body | split("\n") | map(rtrimstr("\r"))
                   | any(. as $l | $heads | any(. as $h | $l | startswith($h)))))
      | sort_by(.created_at, .id) | .[].id'
}
found=$(holding) || exit 1
if [ -n "$found" ]; then
  echo "linked #$c"
  exit 0
fi
url=$(gh issue comment "$c" --body "$entry") || exit 1
mine=${url##*issuecomment-}
# A concurrent review may have added the same id meanwhile: the oldest entry survives.
found=$(holding) || exit 1
keep=$(printf '%s\n' "$found" | head -n 1)
if [ -n "$keep" ] && [ "$keep" != "$mine" ]; then
  gh api -X DELETE "repos/{owner}/{repo}/issues/comments/$mine" >/dev/null || exit 1
  echo "linked #$c"
else
  echo "added #$c"
fi
# hint-followup-collect:end
```

The pull request's hint list (`onDone: list`) is a section of the bound PR's body under its own heading (`## Review hints`), written with `gh pr edit "$pr" --repo "$pr_repo" --body …` — the body re-read first, the section replaced where it exists and appended where not, everything outside it kept byte for byte.
