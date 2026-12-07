# Tracker — GitLab (`glab`)

The **GitLab** branch of `review-issue` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `gitlab`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

Every write is a label move, and they mirror the implement loop's own **Tracker — GitLab (`glab`)** recipe — `glab issue update <iid> --label … --unlabel …`, against the host resolved per repo (**The forge and its host** in `REFERENCE.md`), with the assignee flags on the lease and the reconcile. Which labels those are, and which the review never writes, is **What the review writes** in `REFERENCE.md`.

**Approved revision** — what the requirements are when the description was changed after the label (**Author authority** in `REFERENCE.md`). Who added the label, and when, comes from the label events — they are **not** among the notes; who changed the description since does:

```bash
# $resolved comes from the resolver. The claim took the opening label off before the review
# started, so both opening labels are passed: the last time either was set is the approval.
set -eo pipefail   # a failed read piped into jq would otherwise print `none`
label=$(printf '%s' "$resolved" | jq -rs '.[0].work.labels.approved | if . == false then "" else . // "ai: approved" end')
rerun=$(printf '%s' "$resolved" | jq -rs '.[0].work.labels.changesRequested | if . == false then "" else . // "ai: changes requested" end')
[ -n "$rerun" ] || rerun=$label   # off: the approved label alone, still read past its removal
[ -n "$label" ] || rerun=         # no approval gate: the recipe finds no approval, as without one

# approved-label:begin
# $iid is the issue, $label the label that opened it for the loop. On an explicit re-run of a
# blocked issue, and in a review, $label is the approved label and $rerun the changes-requested
# one. Prints the approval, then every change of the description since.
#
# Label events are not notes. They have an endpoint of their own, which says who added or
# removed which label and when — a label taken off and set again is two events, and the
# LAST one decides. On a re-run or in a review a claim took the label off, so the last
# time either opening label was added decides. `glab api --paginate` prints one array per
# page, hence the `add`.
approval=$(glab api "projects/:id/issues/$iid/resource_label_events" --paginate |
  jq -sc --arg want "$label" --arg rerun "${rerun-}" 'add // []
    | map(select(.label.name == $want or ($rerun != "" and .label.name == $rerun)))
    | if $rerun != "" then map(select(.action == "add")) else . end
    | sort_by(.created_at) | last
    | if . == null or .action != "add" then {approved: "none"}
      else {approved: "label", login: .user.username, id: .user.id, at: .created_at} end')
printf '%s\n' "$approval"

# Who changed the description after that, and when — these ARE system notes.
at=$(printf '%s' "$approval" | jq -r '.at // empty')
[ -z "$at" ] || glab api "projects/:id/issues/$iid/notes?sort=asc" --paginate |
  jq -sc --arg at "$at" 'add // [] | map(select(.system and (.body | test("changed the description")) and .created_at > $at)
    | {login: .author.username, id: .author.id, at: .created_at})'
# approved-label:end
```

Run the block as one command, on a first review and a re-review alike. It reads the last time either opening label was added, whether or not it was removed since, and does not look for an approval withdrawn before the claim: `implement-issue` claims only under a standing label. `approved: none` → neither opening label was ever added: `escalated`, with a comment saying that no approval was found. Where `labels.approved` is `false` there is no approval to find, so `none` is the normal answer there and escalates nothing. A non-zero exit is a failed read, not a verdict. An empty list on the second line → the description is the requirement. GitLab does not hand back the earlier description on every instance, so a change after the approval by someone below Developer usually leaves no approved revision to read — which is `escalated`, not a reason to review against the newer text.

**Hint follow-ups** — the writes **Where hints go** in `REFERENCE.md` names, in GitLab's spelling, each route its own write and only the one the kind's **checked** route names (**The committed value is the approval** there). **`issue`**: deduplicate against every open issue — `glab api --paginate "projects/:id/issues?state=opened&per_page=100"`, every page, never a list capped at a limit — by the `Hint id: <id>` line; one match is linked, none → create with `glab issue create` (the repo's `needsTriage` label where it names one, never a lifecycle label), then look again. **`collect`**: check the collection is open, deduplicate against its description and every one of its notes (`glab api --paginate "projects/:id/issues/<iid>/notes?per_page=100"`, system notes dropped) — an entry already in the description, checked or not, keeps its state and gets no second one — and where there is none add the entry as a note of its own with `glab issue note <iid> -m …` — never by rewriting the description, which loses a concurrent entry or a human's tick — then look again. A link to an existing entry reports whether it is ticked (`checked` or `unchecked`), so the verdict can say a ticked hint came back. **Capture each `glab api` read and check its status before handing the output to `jq`**: piped straight in, a failed request reads as no match. A failed first look writes nothing, and a failed second look, or one that does not show your own write, leaves routing pending. **Nothing is ever closed, marked `/duplicate` or deleted to settle a duplicate**: GitLab makes neither a note's deletion nor an issue's close conditional on the revision a look saw, and neither the account nor the provenance proves a match is a review's own. Where the first look or the second finds more than one issue or entry carrying the id — every checkbox line counts, two in one description or note are two entries — every match is kept and the hint counts as routed: the id and every match, each entry with its place and ticked state, are named for a human to merge — in the verdict under `onDone: list`, in the run's report under `drop` — and the source issue still reaches `accepted`. Why: **Concurrent reviews** in `REFERENCE.md`. The merge request's hint list is a `## Review hints` section of its description, rewritten in place with `glab mr update`.
