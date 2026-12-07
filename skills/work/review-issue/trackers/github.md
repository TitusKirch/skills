# Tracker — GitHub (`gh`)

The **GitHub** branch of `review-issue` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `github`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

Every write is a label move, and they mirror the implement loop's own **Tracker — GitHub (`gh`)** recipe — `gh issue edit <n> --add-label … --remove-label …`, with `--add-assignee` on the lease and `--remove-assignee` where the reconcile drops it. Which labels those are, and which the review never writes, is **What the review writes** in `REFERENCE.md`.

**Approved revision** — what the requirements are when the body was edited after the label (**Author authority** in `REFERENCE.md`). The label event is the approval; the edit history says what the body was then — where it can be shown in full:

```bash
# $resolved comes from the resolver. The claim took the opening label off before the review
# started, so both opening labels are passed: the last time either was set is the approval.
set -eo pipefail   # a failed read piped into jq would otherwise print `none`
label=$(printf '%s' "$resolved" | jq -rs '.[0].work.labels.approved | if . == false then "" else . // "ai: approved" end')
rerun=$(printf '%s' "$resolved" | jq -rs '.[0].work.labels.changesRequested | if . == false then "" else . // "ai: changes requested" end')
[ -n "$rerun" ] || rerun=$label   # off: the approved label alone, still read past its removal
[ -n "$label" ] || rerun=         # no approval gate: the recipe finds no approval, as without one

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
      def is($l): $l != "" and (.name | test("\\A\\Q\($l)\\E\\z"; "i")); # GitHub ignores case
      map(select(is($want) or is($rerun)))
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

Run the block as one command, on a first review and a re-review alike. It reads the last time either opening label was set, whether or not it was removed since, and does not look for an approval withdrawn before the claim: `implement-issue` claims only under a standing label. The verdict is the implement loop's own: `current` → the body is the requirement; `revision` → `text` is, plus what authorized editors changed in `later`, each revision judged by its own editor; `unreadable` → `escalated`, never a review against the newer text; `none` → neither opening label was ever set: `escalated` too, with a comment saying that no approval was found. Where `labels.approved` is `false` there is no approval to find, so `none` is the normal answer there and escalates nothing. A failed read of either call is not a verdict: the block exits non-zero, and nothing is escalated as `none`.

**Hint follow-ups** — the writes **Where hints go** in `REFERENCE.md` names, on a verdict settled as `accepted` and before its label lands, and only for a kind whose **checked** route (**The committed value is the approval** in `REFERENCE.md`) names them. **The two routes are two blocks: run exactly the one the kind's route names, and never both** — the `issue` block creates nothing in a collection, the `collect` block creates no issue. Each reads its whole destination over every page, links the one match it finds or writes where it finds none, then looks again for a [concurrent review](REFERENCE.md#concurrent-reviews) that landed the same id. **Neither block ever closes an issue or deletes a comment**: GitHub makes neither conditional on the revision a read saw, and nothing proves who wrote a match, so a duplicate is kept and reported, never taken back. `$id` is the hint id, `$n` the source issue, `$sha` the full reviewed SHA. Each block prints one line on stdout — `created`, `linked`, `added` or `duplicate` and the destination; a collection's line also carries each entry's place and whether it is `checked` or `unchecked`, so the verdict can say a ticked hint came back — and exits **0 once the hint is at its destination**, a duplicate included: more than one match for the id is reported for a human to merge, with every match named — in the verdict under `onDone: list`, in the run's report under `drop` — and never holds the source issue out of `accepted`. It **exits non-zero only where routing is not settled**: a read that failed, a write that did not land, or a second look that does not show the run's own write. Non-zero keeps the issue out of `accepted`, and the next review runs the same block under the same id.

**A read's own status is checked before its output is used.** Each read captures the paginated `gh api` call first and only then hands its output to `jq`; piping the call straight into `jq` reports `jq`'s status, so a failed request reads as "no match" and the block writes a duplicate it then reports as success.

The `issue` route — `$title` is the hint in a few words, `$line` its own verdict line, `$triage` the repo's `work.labels.needsTriage` where it names a label, else empty; never a lifecycle label:

```bash
# hint-followup-issue:begin
# Every OPEN issue whose body carries the id line, lowest number first, over every page, one JSON
# object per line. The REST list pages through all of them (gh issue list stops at its --limit)
# and carries pull requests too, which are dropped. The id is matched as a whole line of data,
# never as search text.
carrying() {
  raw=$(gh api "repos/{owner}/{repo}/issues?state=open&per_page=100" --paginate \
    --jq '.[] | select(.pull_request == null) | {number, body: (.body // "")}') || return 1
  printf '%s\n' "$raw" | jq -s -c --arg want "Hint id: $id" '
    map(select(.body | split("\n") | map(rtrimstr("\r")) | any(. == $want)))
    | sort_by(.number) | .[] | {number}'
}
# More than one open issue carrying the id is left exactly as it is: no close, whoever wrote them.
# The hint is at its destination all the same, so the line names every match for a human to
# merge and the block exits 0: a duplicate never holds the source issue out of done.
duplicate() {
  echo "duplicate $(printf '%s\n' "$found" | jq -s -r 'map("#\(.number)") | join(" ")')"
  exit 0
}
found=$(carrying) || exit 1
case $(printf '%s\n' "$found" | jq -s length) in
0) ;;
1) echo "linked #$(printf '%s\n' "$found" | jq -r .number)"; exit 0 ;;
*) duplicate ;;
esac
url=$(gh issue create --title "$title" \
  --body "$(printf '%s\n\nFrom #%s at %s\n\nHint id: %s\n' "$line" "$n" "$sha" "$id")" \
  ${triage:+--label "$triage"}) || exit 1
mine=${url##*/}
# A concurrent review may have created the same id meanwhile. A second look that failed, or that
# does not show this run's own issue, settles nothing; one that shows a second match is a duplicate.
found=$(carrying) || exit 1
# jq -e is no test here: jq 1.6 exits 0 on empty input, so the answer is compared as text.
seen=$(printf '%s\n' "$found" | jq -s --arg mine "$mine" 'any(.[]; (.number | tostring) == $mine)')
[ "$seen" = true ] || { echo "inconclusive $id: #$mine is not in the second look" >&2; exit 1; }
[ "$(printf '%s\n' "$found" | jq -s length)" = 1 ] || duplicate
echo "created #$mine"
# hint-followup-issue:end
```

The `collect` route — `$c` is the collection the checked route names, `$hint` the hint's entry text after its id, on one line: `<kind> · <severity> — <what and where>`. The block builds the entry in the format **Where hints go** shows from it, `$id`, `$n` and `$sha`. The entry is a **comment** of its own on the collection, never an edit of its body: a comment is created whole, so a concurrent review's entry and a human's tick survive, where reading the body and writing it back would overwrite both. **The description is still read**: an entry an earlier copy wrote there, checked or not, is the id's entry and keeps its state, so the id gets no second one:

```bash
# hint-followup-collect:begin
# The collection must be an open issue; anything else is "the missing collection" in
# REFERENCE.md, never a write.
state=$(gh issue view "$c" --json state --jq .state 2>/dev/null) || state=
[ "$state" = OPEN ] || { echo "collection #$c unusable: ${state:-not an issue}" >&2; exit 1; }
# The entry exactly as Where hints go shows it.
entry=$(printf -- '- [ ] `%s` — %s · from #%s at %s' "$id" "$hint" "$n" "$sha")
# Every ENTRY on the collection carrying this id, one JSON object per line: where it is and
# whether it is ticked. An entry is a checkbox line, not the place holding it, so a description or
# a comment with two such lines yields two entries. The description comes first, its entries as
# "description line <k>", then each comment, oldest first, over every page. Each read's status is
# checked before its output is used.
holding() {
  desc=$(gh api "repos/{owner}/{repo}/issues/$c" --jq '.body // ""') || return 1
  raw=$(gh api "repos/{owner}/{repo}/issues/$c/comments?per_page=100" --paginate \
    --jq '.[] | {id, created_at, body: (.body // "")}') || return 1
  printf '%s\n' "$raw" | jq -s -c --arg id "$id" --arg desc "$desc" '
    def entries: split("\n") | map(rtrimstr("\r")) | to_entries
      | map(select(.value as $l | ["- [ ] `\($id)`", "- [x] `\($id)`", "- [X] `\($id)`"]
                                  | any(. as $h | $l | startswith($h)))
            | {line: (.key + 1), checked: (.value | startswith("- [ ]") | not)});
    ($desc | entries | map({where: "description", line, checked}))
    + (sort_by(.created_at, .id)
       | map(.id as $cid | .body | entries | map({where: "comment", id: $cid, line, checked})) | add // [])
    | .[]'
}
# Each entry's place and state: "description line <k>" or "comment <id>" (with "line <k>" where
# that comment holds more than one), then checked or unchecked.
places() {
  printf '%s\n' "$found" | jq -s -r '. as $all | map(. as $e
    | (if .where == "description" then "description line \(.line)"
       else "comment \(.id)" + (if ([$all[] | select(.where == "comment" and .id == $e.id)] | length) > 1
                                 then " line \(.line)" else "" end) end)
      + (if .checked then " checked" else " unchecked" end)) | join(", ")'
}
# More than one entry carrying the id is left exactly as it is: no comment is deleted and the
# description is never rewritten, whoever wrote them. The hint is in the collection all the same,
# so the line names every entry, with its state, for a human to merge, and the block exits 0.
duplicate() {
  echo "duplicate #$c: $(places)"
  exit 0
}
found=$(holding) || exit 1
case $(printf '%s\n' "$found" | jq -s length) in
0) ;;
# "checked" is a hint that came back after a human marked it done, which the verdict reports.
1) echo "linked #$c $(printf '%s\n' "$found" | jq -r 'if .checked then "checked" else "unchecked" end')"; exit 0 ;;
*) duplicate ;;
esac
url=$(gh issue comment "$c" --body "$entry") || exit 1
mine=${url##*issuecomment-}
# A concurrent review may have added the same id meanwhile. A second look that failed, or that
# does not show this run's own comment, settles nothing; one that shows a second entry is a duplicate.
found=$(holding) || exit 1
seen=$(printf '%s\n' "$found" | jq -s --arg mine "$mine" 'any(.[]; .where == "comment" and (.id | tostring) == $mine)')
[ "$seen" = true ] || { echo "inconclusive $id: comment $mine on #$c is not in the second look" >&2; exit 1; }
[ "$(printf '%s\n' "$found" | jq -s length)" = 1 ] || duplicate
echo "added #$c"
# hint-followup-collect:end
```

The pull request's hint list (`onDone: list`) is a section of the bound PR's body under its own heading (`## Review hints`), written with `gh pr edit "$pr" --repo "$pr_repo" --body …` — the body re-read first, the section replaced where it exists and appended where not, everything outside it kept byte for byte.
