# Tracker — GitLab (`glab`)

The **GitLab** branch of the work loop — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `gitlab`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

The same lifecycle over GitLab Issues, driven by `glab` against the resolved host (**The forge and its host** in `REFERENCE.md`). The mechanics below are `trackers/github.md`'s in GitLab's spelling; anything not named here is unchanged.

- **Lifecycle** — labels are flat, as on GitHub. Flip with `glab issue update <n> --label <x> --unlabel <y>`, in **one call** with the assignee, so the lease stays a single write. A **group label** is applied by name exactly like a project label, and reads back among the issue's labels either way.
- **Assignee** — claim with `--assignee "+<user>"`; without the `+` it replaces whoever is assigned. Where the project allows one assignee and it is taken, GitLab keeps that one: leave it, the label is the claim. Give back with `--assignee "-<user>"`, only where `<user>` was not assigned before the claim, and never with `--unassign`, which drops everyone. A reclaim drops only the account that set `implementing`.
- **Dependencies** — the **linked-issue** relation with `link_type: blocks` / `is_blocked_by` (`glab api projects/:id/issues/:iid/links`). That is the edge, in place of GitHub's `blockedBy`/`parent`; GitLab's epics are a group-level object and are **not** read here.
- **Mutex** — the same `mutex: <group>` label convention as GitHub, read off the labels the issue list already returns (**Parallel-batch mutex** in `REFERENCE.md`).
- **Eligible** — the recipe of **Selection query** in `REFERENCE.md`.
- **MR link** — `Closes #<n>` in the merge-request description links and auto-closes on merge **into the default branch only** — the same rule as GitHub, so with a non-default `pr.base` it is traceability, not the route to `accepted` (**Terminal `accepted`, and what `awaitingReview` / `reviewing` mean now** in `REFERENCE.md`).
- **Reconcile** — find an issue's merge requests with `glab api projects/:id/issues/:iid/related_merge_requests`, whose entries carry `state` and `merged_at` (**Reconcile** in `REFERENCE.md`).
- **Approved revision** — the three facts of **Which revision the label approved** in `REFERENCE.md`, by one command. Its last argument is the label the issue is claimed from, `approved` or `changesRequested`, or `rerun` on an explicit re-run of a blocked issue and before `approved` is set back:

  ```sh
  sh "$skill/templates/work-loop.sh" approved gitlab <iid> approved
  ```

  The first line is the approval, the second every change of the description since. A non-zero exit is a failed read, not a verdict.

  `approved: none` → the label is not on record as standing (on a re-run: neither opening label was ever added), and nothing was approved; `implementing` → the **resume** of step 3. Otherwise the member API settles the approver and, where given, who `opened` it, and each later change is judged by its own author. **An empty second line** → the description is the approved text. **A change by someone below Developer** → GitLab does not hand back the earlier description on every instance, so there is usually no approved revision to read — which is the rule's stop for a human, not a reason to work from the newer text. A change by an authorized author vouches for what it changed, and for nothing an earlier change by someone else put there.
