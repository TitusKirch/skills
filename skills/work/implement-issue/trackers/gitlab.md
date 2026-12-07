# Tracker — GitLab (`glab`)

The **GitLab** branch of the work loop — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `gitlab`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

The same lifecycle over GitLab Issues, driven by `glab` against the resolved host (**The forge and its host** in `REFERENCE.md`). The mechanics below are `trackers/github.md`'s in GitLab's spelling; anything not named here is unchanged.

- **Lifecycle** — labels are flat, as on GitHub. Flip with `glab issue update <n> --label <x> --unlabel <y>`, assign with `--assignee <user>`. **One call carries both flags**, so the lease stays a single write; `--unlabel` is `gh`'s `--remove-label`. A **group label** is applied by name exactly like a project label, and reads back among the issue's labels either way.
- **Dependencies** — the **linked-issue** relation with `link_type: blocks` / `is_blocked_by` (`glab api projects/:id/issues/:iid/links`). That is the edge, in place of GitHub's `blockedBy`/`parent`; GitLab's epics are a group-level object and are **not** read here.
- **Mutex** — the same `mutex: <group>` label convention as GitHub, read off the labels the issue list already returns (**Parallel-batch mutex** in `REFERENCE.md`).
- **Eligible** — `glab issue list --label '<approved>' --per-page 100 --output json`, paged to the end (**Selection query** in `REFERENCE.md`), plus a second call for the changes-requested label. **`glab` ANDs a comma-separated `--label`**, where `gh`'s search qualifier ORs it, so the implement loop's two inputs are **two calls unioned locally** — never one comma-joined argument, which would select issues carrying _both_ labels and silently drain an empty queue. Priority via `work.priorityLabels`, exactly as on GitHub.
- **MR link** — `Closes #<n>` in the merge-request description links and auto-closes on merge **into the default branch only** — the same rule as GitHub, so with a non-default `pr.base` it is traceability, not the route to `accepted` (**Terminal `accepted`, and what `awaitingReview` / `reviewing` mean now** in `REFERENCE.md`).
- **Reconcile** — find an issue's merge requests with `glab api projects/:id/issues/:iid/related_merge_requests`, whose entries carry `state` and `merged_at`. That is **Reconcile** in `REFERENCE.md`'s artifact query on this tracker.
- **Approved revision** — the three facts of **Which revision the label approved** in `REFERENCE.md`. **Who added the label and when** comes from the label events, which are **not** among the notes; **who changed the description and when** does:

  ```bash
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

  `approved: none` → the label is not on record as standing (on a re-run: neither opening label was ever added), and nothing was approved. Otherwise the member API settles the approver, and each later change is judged by its own author. **An empty second line** → the description is the approved text. **A change by someone below Developer** → GitLab does not hand back the earlier description on every instance, so there is usually no approved revision to read — which is the rule's stop for a human, not a reason to work from the newer text. A change by an authorized author vouches for what it changed, and for nothing an earlier change by someone else put there.
