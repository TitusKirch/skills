# Tracker — GitLab (`glab`)

The **GitLab** branch of `work-review` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `gitlab`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

Every write is a label move, and they mirror the implement loop's own **Tracker — GitLab (`glab`)** recipe — `glab issue update <iid> --label … --unlabel …`, against the host resolved per repo (**The forge and its host** in `REFERENCE.md`), with the assignee flags on the lease and the reconcile. Which labels those are, and which the review never writes, is **What the review writes** in `REFERENCE.md`.

**Approved revision** — what the requirements are when the description was changed after the label (**Author authority** in `REFERENCE.md`). Who added the label, and when, comes from the label events — they are **not** among the notes; who changed the description since does:

```bash
# approved-label:begin
# $iid is the issue, $label the label that opened it for the loop. On an explicit re-run of a
# blocked issue, $label is the ready label and $rerun the changes-requested one. Prints the
# approval, then every change of the description since.
#
# Label events are not notes. They have an endpoint of their own, which says who added or
# removed which label and when — a label taken off and set again is two events, and the
# LAST one decides. On a re-run the blocked run's lease took the label off, so the last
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

`approved: none` → nothing was approved. An empty second line → the description is the requirement. GitLab does not hand back the earlier description on every instance, so a change after the approval by someone below Developer usually leaves no approved revision to read — which is `needs human`, not a reason to review against the newer text.

**Hint follow-ups** — the writes **Where hints go** in `REFERENCE.md` names, in GitLab's spelling, each route its own write and only the one the kind's **checked** route names (**The committed value is the approval** there). **`issue`**: deduplicate against every open issue — `glab api --paginate "projects/:id/issues?state=opened&per_page=100"`, every page, never a list capped at a limit — by the `Hint id: <id>` line, create with `glab issue create` (the repo's `needsTriage` label where it names one, never a lifecycle label), then look again: where an issue with a lower iid carries the id too, close your own with a `/duplicate #<iid>` note and link the survivor — only while your own is still untouched by the test below; a note, an assignee or an edit on it since leaves routing pending and is reported. **`collect`**: check the collection is open, deduplicate against its description and every one of its notes (`glab api --paginate "projects/:id/issues/<iid>/notes?per_page=100"`, system notes dropped) — an entry already in the description, checked or not, keeps its state and gets no second one — add the entry as a note of its own with `glab issue note <iid> -m …` — never by rewriting the description, which loses a concurrent entry or a human's tick — then look again: where an older note carries the id, delete your own (`glab api -X DELETE "projects/:id/issues/<iid>/notes/<note_id>"`) — only while it is still untouched; a tick or an edit since leaves routing pending and is reported. A link to an existing entry reports whether it is ticked (`checked` or `unchecked`), so the verdict can say a ticked hint came back. **Capture each `glab api` read and check its status before handing the output to `jq`**: piped straight in, a failed request reads as no match. A failed first look writes nothing, and a failed second look, or one that does not show your own write, leaves routing pending. **Where the first look already finds more than one match**, the lowest iid or the oldest note survives, and a later one is closed with `/duplicate` or deleted only where it is provably a review's own untouched write — authored by the identity this run writes as (`glab api user`), its description or note still exactly what the recipe writes, in the full format and with its provenance — the source issue and the full reviewed SHA — resolving in the project (`glab api "projects/:id/issues/<iid>"`, `glab api "projects/:id/repository/commits/<sha>"`), and never edited (`updated_at` equal to `created_at`; on an issue, no user note and no assignee); the account alone proves nothing, since a review may run as a maintainer, so a maintainer's own note for the id is kept. Any other leaves routing pending and is reported. Why: **Concurrent reviews** in `REFERENCE.md`. The merge request's hint list is a `## Review hints` section of its description, rewritten in place with `glab mr update`.
