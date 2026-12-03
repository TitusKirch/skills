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

**Hint follow-ups** — the writes **Where hints go** in `REFERENCE.md` names, on a verdict settled as `done` and before its label lands, and only for a kind whose **checked** route (**The committed value is the approval** in `REFERENCE.md`) names them. **The two routes are two blocks: run exactly the one the kind's route names, and never both** — the `issue` block creates nothing in a collection, the `collect` block creates no issue. Each reads its whole destination over every page, settles any earlier duplicate it finds, writes, looks again and takes back its own write where a [concurrent review](REFERENCE.md#concurrent-reviews) landed the same id first. `$id` is the hint id, `$n` the source issue, `$sha` the full reviewed SHA. Each block prints one line — `created`, `linked` or `added` and the destination, and a collection's `linked` also whether the surviving entry is `checked` or `unchecked`, so the verdict can say a ticked hint came back — and **exits non-zero wherever routing is not settled**: a read that failed, a write that did not land, a second look that does not show the run's own write, a duplicate nobody can prove is a review's own ([recovering a duplicate](REFERENCE.md#concurrent-reviews)), or the run's own duplicate changed by someone since it was written, which it names on stderr. Non-zero keeps the issue out of `done`, and the next review runs the same block under the same id.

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
    --jq '.[] | select(.pull_request == null)
          | {number, author: .user.login, comments, body: (.body // ""),
             assignees: [.assignees[].login], labels: [.labels[].name]}') || return 1
  printf '%s\n' "$raw" | jq -s -c --arg want "Hint id: $id" '
    map(select(.body | split("\n") | map(rtrimstr("\r")) | any(. == $want)))
    | sort_by(.number) | .[]'
}
# The provenance a review writes — the source issue and the full reviewed SHA — names an issue and
# a commit of this repository. A read that fails proves nothing.
provenance() {
  gh api "repos/{owner}/{repo}/issues/$1" --jq .number >/dev/null 2>&1 &&
    gh api "repos/{owner}/{repo}/commits/$2" --jq .sha >/dev/null 2>&1
}
# A match that is provably a review's own write nobody has touched: opened by the identity this
# run writes as, its body still exactly what the create below writes — provenance included, and
# that provenance resolving — never edited, with no comment, no assignee and no label but the
# triage one. The account alone proves nothing, since a review can run as a maintainer. Only such
# a match is ever closed.
untouched() {
  prov=$(printf '%s' "$1" | jq -r --arg me "$me" --arg id "$id" --arg triage "$triage" '
    (.body | rtrimstr("\n") | split("\n\n")) as $p
    | if .author == $me and .comments == 0 and .assignees == []
         and ((.labels - [$triage]) == [])
         and ($p | length) == 3 and ($p[0] | length > 0) and ($p[0] | contains("\n") | not)
         and $p[2] == "Hint id: \($id)"
      then $p[1] | capture("^From #(?<n>[0-9]+) at (?<sha>[0-9a-f]{40})$") | "\(.n) \(.sha)"
      else empty end') || return 1
  [ -n "$prov" ] && provenance "${prov% *}" "${prov#* }" || return 1
  k=$(printf '%s' "$1" | jq -r .number)
  never=$(gh api graphql -F o='{owner}' -F r='{repo}' -F n="$k" -f query='
    query($o: String!, $r: String!, $n: Int!) {
      repository(owner: $o, name: $r) { issue(number: $n) { lastEditedAt } } }' \
    --jq '.data.repository.issue.lastEditedAt == null') || return 1
  [ "$never" = true ]
}
me=$(gh api user --jq .login) || exit 1
found=$(carrying) || exit 1
if [ -n "$found" ]; then
  # The lowest number survives. Every later match is closed only where untouched() proves it is
  # a review's own write, an earlier run's included; anything else stays pending for a human.
  keep=$(printf '%s\n' "$found" | head -n 1 | jq -r .number)
  left=
  while IFS= read -r m; do
    [ -n "$m" ] || continue
    k=$(printf '%s' "$m" | jq -r .number)
    if untouched "$m"; then
      gh issue close "$k" --reason "not planned" --comment "Duplicate of #$keep (hint id \`$id\`)." || exit 1
    else
      left="$left #$k"
    fi
  done <<<"$(printf '%s\n' "$found" | tail -n +2)"
  if [ -n "$left" ]; then
    echo "conflict $id: #$keep survives;$left carry the id too and are not provably a review's own write" >&2
    exit 1
  fi
  echo "linked #$keep"
  exit 0
fi
url=$(gh issue create --title "$title" \
  --body "$(printf '%s\n\nFrom #%s at %s\n\nHint id: %s\n' "$line" "$n" "$sha" "$id")" \
  ${triage:+--label "$triage"}) || exit 1
mine=${url##*/}
# A concurrent review may have created the same id meanwhile: the lowest number survives. A
# second look that failed, or that does not show this run's own issue, settles nothing.
found=$(carrying) || exit 1
# jq -e is no test here: jq 1.6 exits 0 on empty input, so the answer is compared as text.
seen=$(printf '%s\n' "$found" | jq -s --arg mine "$mine" 'any(.[]; (.number | tostring) == $mine)')
[ "$seen" = true ] || { echo "inconclusive $id: #$mine is not in the second look" >&2; exit 1; }
keep=$(printf '%s\n' "$found" | head -n 1 | jq -r .number)
if [ "$keep" != "$mine" ]; then
  # Taken back only while still untouched: a maintainer may have commented on it, assigned it or
  # edited it since the create, and that is kept and left for a human, never closed.
  own=$(printf '%s\n' "$found" | jq -c --arg mine "$mine" 'select((.number | tostring) == $mine)')
  if ! untouched "$own"; then
    echo "conflict $id: #$keep survives; this run's #$mine carries the id too and was changed since it was created" >&2
    exit 1
  fi
  gh issue close "$mine" --reason "not planned" --comment "Duplicate of #$keep (hint id \`$id\`)." || exit 1
  echo "linked #$keep"
else
  echo "created #$mine"
fi
# hint-followup-issue:end
```

The `collect` route — `$c` is the collection the checked route names, `$hint` the hint's entry text after its id, on one line: `<kind> · <severity> — <what and where>`. The block builds the entry in the format **Where hints go** shows from it, `$id`, `$n` and `$sha`, so the recognition below matches exactly what a review writes. The entry is a **comment** of its own on the collection, never an edit of its body: a comment is created whole, so a concurrent review's entry and a human's tick survive, where reading the body and writing it back would overwrite both. **The description is still read**: an entry an earlier copy wrote there, checked or not, is the collection's earliest and keeps its state, so the id gets no second entry:

```bash
# hint-followup-collect:begin
# The collection must be an open issue; anything else is "the missing collection" in
# REFERENCE.md, never a write.
state=$(gh issue view "$c" --json state --jq .state 2>/dev/null) || state=
[ "$state" = OPEN ] || { echo "collection #$c unusable: ${state:-not an issue}" >&2; exit 1; }
# The entry exactly as Where hints go shows it, built here so the test below can recognise it.
entry=$(printf -- '- [ ] `%s` — %s · from #%s at %s' "$id" "$hint" "$n" "$sha")
# Every place on the collection holding this id's entry, one JSON object per line with whether
# that entry is ticked: the description first, as "description", then each comment, oldest
# first, over every page. Each read's status is checked before its output is used.
holding() {
  desc=$(gh api "repos/{owner}/{repo}/issues/$c" --jq '.body // ""') || return 1
  raw=$(gh api "repos/{owner}/{repo}/issues/$c/comments?per_page=100" --paginate \
    --jq '.[] | {id, created_at, updated_at, author: .user.login, body: (.body // "")}') || return 1
  printf '%s\n' "$raw" | jq -s -c --arg id "$id" --arg desc "$desc" '
    def line: split("\n") | map(rtrimstr("\r"))
      | map(select(. as $l | ["- [ ] `\($id)`", "- [x] `\($id)`", "- [X] `\($id)`"]
                             | any(. as $h | $l | startswith($h)))) | .[0];
    def ticked: startswith("- [ ]") | not;
    (($desc | line) as $e | if $e != null then [{id: "description", checked: ($e | ticked)}] else [] end)
    + (map((.body | line) as $e | select($e != null) | . + {checked: ($e | ticked)})
       | sort_by(.created_at, .id))
    | .[]'
}
# The provenance a review writes — the source issue and the full reviewed SHA — names an issue and
# a commit of this repository. A read that fails proves nothing.
provenance() {
  gh api "repos/{owner}/{repo}/issues/$1" --jq .number >/dev/null 2>&1 &&
    gh api "repos/{owner}/{repo}/commits/$2" --jq .sha >/dev/null 2>&1
}
# A comment that is provably a review's own entry nobody has touched: written by the identity this
# run writes as, never edited (a tick is an edit), and nothing but one unchecked entry line in the
# exact format built above — kind, severity, source issue and full SHA — whose provenance
# resolves. The account alone proves nothing, since a review can run as a maintainer, so a
# maintainer's own line for the id is kept. Only such a comment is ever deleted; the description
# never is.
untouched() {
  prov=$(printf '%s' "$1" | jq -r --arg me "$me" --arg id "$id" '
    (.body | rtrimstr("\n")) as $b
    | if .author == $me and .created_at == .updated_at and ($b | contains("\n") | not)
         and ($b | startswith("- [ ] `\($id)` — "))
      then $b | ltrimstr("- [ ] `\($id)` — ")
        | capture("^(hardening|style) · (high|medium|low) — .+ · from #(?<n>[0-9]+) at (?<sha>[0-9a-f]{40})$")
        | "\(.n) \(.sha)"
      else empty end') || return 1
  [ -n "$prov" ] && provenance "${prov% *}" "${prov#* }"
}
# The survivor and whether its entry is ticked: "checked" is a hint that came back after a human
# marked it done, which the verdict reports.
settled() {
  printf '%s\n' "$found" | head -n 1 | jq -r 'if .checked then "checked" else "unchecked" end'
}
me=$(gh api user --jq .login) || exit 1
found=$(holding) || exit 1
if [ -n "$found" ]; then
  # The description, else the oldest comment, survives. Every later comment is deleted only where
  # untouched() proves it is a review's own entry, an earlier run's included.
  left=
  while IFS= read -r m; do
    [ -n "$m" ] || continue
    k=$(printf '%s' "$m" | jq -r .id)
    if untouched "$m"; then
      gh api -X DELETE "repos/{owner}/{repo}/issues/comments/$k" >/dev/null || exit 1
    else
      left="$left $k"
    fi
  done <<<"$(printf '%s\n' "$found" | tail -n +2)"
  if [ -n "$left" ]; then
    echo "conflict $id on #$c: $(printf '%s\n' "$found" | head -n 1 | jq -r .id) survives; comments$left carry the id too and are not provably a review's own entry" >&2
    exit 1
  fi
  echo "linked #$c $(settled)"
  exit 0
fi
url=$(gh issue comment "$c" --body "$entry") || exit 1
mine=${url##*issuecomment-}
# A concurrent review may have added the same id meanwhile: the oldest entry survives. A second
# look that failed, or that does not show this run's own comment, settles nothing.
found=$(holding) || exit 1
seen=$(printf '%s\n' "$found" | jq -s --arg mine "$mine" 'any(.[]; (.id | tostring) == $mine)')
[ "$seen" = true ] || { echo "inconclusive $id: comment $mine on #$c is not in the second look" >&2; exit 1; }
keep=$(printf '%s\n' "$found" | head -n 1 | jq -r .id)
if [ "$keep" != "$mine" ]; then
  # Taken back only while still untouched: a human may have ticked or edited it since, and that
  # is kept and left for a human to merge, never deleted.
  own=$(printf '%s\n' "$found" | jq -c --arg mine "$mine" 'select((.id | tostring) == $mine)')
  if ! untouched "$own"; then
    echo "conflict $id on #$c: $keep survives; this run's comment $mine carries the id too and was changed since it was written" >&2
    exit 1
  fi
  gh api -X DELETE "repos/{owner}/{repo}/issues/comments/$mine" >/dev/null || exit 1
  echo "linked #$c $(settled)"
else
  echo "added #$c"
fi
# hint-followup-collect:end
```

The pull request's hint list (`onDone: list`) is a section of the bound PR's body under its own heading (`## Review hints`), written with `gh pr edit "$pr" --repo "$pr_repo" --body …` — the body re-read first, the section replaced where it exists and appended where not, everything outside it kept byte for byte.
