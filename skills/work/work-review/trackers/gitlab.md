# Tracker — GitLab (`glab`)

The **GitLab** branch of `work-review` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `gitlab`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

Every write is a label move, and they mirror the implement loop's own **Tracker — GitLab (`glab`)** recipe — `glab issue update <iid> --label … --unlabel …`, against the host resolved per repo (**The forge and its host** in `REFERENCE.md`), with the assignee flags on the lease and the reconcile. Which labels those are, and which the review never writes, is **What the review writes** in `REFERENCE.md`.

**Approved revision** — what the requirements are when the description was changed after the label (**Author authority** in `REFERENCE.md`). The issue's system notes (`glab api projects/:id/issues/:iid/notes?sort=asc --paginate`, entries with `system: true`) say who added the label, who changed the description, and when. GitLab does not hand back the earlier description on every instance, so a change after the approval by someone below Developer usually leaves no approved revision to read — which is `needs human`, not a reason to review against the newer text.
