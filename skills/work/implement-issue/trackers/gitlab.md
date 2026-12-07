# Tracker — GitLab (`glab`)

The **GitLab** branch of the work loop — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `gitlab`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

The same lifecycle over GitLab Issues, driven by `glab` against the resolved host (**The forge and its host** in `REFERENCE.md`). The mechanics below are `trackers/github.md`'s in GitLab's spelling; anything not named here is unchanged.

- **Lifecycle** — labels are flat, as on GitHub. Flip with `glab issue update <n> --label <x> --unlabel <y>`, assign with `--assignee <user>`. **One call carries both flags**, so the lease stays a single write; `--unlabel` is `gh`'s `--remove-label`. A **group label** is applied by name exactly like a project label, and reads back among the issue's labels either way.
- **Dependencies** — the **linked-issue** relation with `link_type: blocks` / `is_blocked_by` (`glab api projects/:id/issues/:iid/links`). That is the edge, in place of GitHub's `blockedBy`/`parent`; GitLab's epics are a group-level object and are **not** read here.
- **Mutex** — the same `mutex: <group>` label convention as GitHub, read off the labels the issue list already returns (**Parallel-batch mutex** in `REFERENCE.md`).
- **Eligible** — `glab issue list --label '<approved>' --per-page 100 --output json`, paged to the end (**Selection query** in `REFERENCE.md`), plus a second call for the changes-requested label, all piped into `sh templates/work-loop.sh partition`. Never one comma-joined `--label`, which `glab` ANDs.
- **MR link** — `Closes #<n>` in the merge-request description links and auto-closes on merge **into the default branch only** — the same rule as GitHub, so with a non-default `pr.base` it is traceability, not the route to `accepted` (**Terminal `accepted`, and what `awaitingReview` / `reviewing` mean now** in `REFERENCE.md`).
- **Reconcile** — find an issue's merge requests with `glab api projects/:id/issues/:iid/related_merge_requests`, whose entries carry `state` and `merged_at`. That is **Reconcile** in `REFERENCE.md`'s artifact query on this tracker.
- **Approved revision** — the three facts of **Which revision the label approved** in `REFERENCE.md`, by one command. Its last argument is the label the issue is claimed from, `approved` or `changesRequested`, or `rerun` on an explicit re-run of a blocked issue:

  ```sh
  sh templates/work-loop.sh approved gitlab <iid> approved
  ```

  The first line is the approval, the second every change of the description since. A non-zero exit is a failed read, not a verdict.

  `approved: none` → the label is not on record as standing (on a re-run: neither opening label was ever added), and nothing was approved. Otherwise the member API settles the approver, and each later change is judged by its own author. **An empty second line** → the description is the approved text. **A change by someone below Developer** → GitLab does not hand back the earlier description on every instance, so there is usually no approved revision to read — which is the rule's stop for a human, not a reason to work from the newer text. A change by an authorized author vouches for what it changed, and for nothing an earlier change by someone else put there.
