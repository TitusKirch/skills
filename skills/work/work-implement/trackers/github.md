# Tracker — GitHub (`gh`)

The **GitHub** branch of the work loop — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `github`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

- **Lifecycle** — labels are flat (`ai: ready` …); flip with `gh issue edit <n> --add-label <x> --remove-label <y>`, assign with `--add-assignee`.
- **Dependencies** — `blockedBy` / `parent`, GraphQL-only (see **Dependency ordering** in `REFERENCE.md`).
- **Mutex** — the `mutex: <group>` label convention (GitHub has no order-free relation); read straight off the labels `gh issue list --json …,labels` already returns, so it costs no extra call (**Parallel-batch mutex** in `REFERENCE.md`).
- **Eligible** — `gh issue list --state open --label … --limit 1000`: without `--limit` the list stops at 30 rows, and a list that comes back at exactly its limit may be a prefix (**Selection query** in `REFERENCE.md`). Priority via `work.priorityLabels`.
- **PR link** — `Closes #<n>` in the PR body links the PR to the issue, and auto-closes it on merge **into the default branch only**. With a non-default `pr.base` (e.g. `dev`) that merge fires neither, so the keyword is **traceability, not the route to `done`** (**Terminal `done`, and what `reviewRequested` / `reviewing` mean now** in `REFERENCE.md`).
- **Reconcile** — find an issue's pull request through the issue's timeline and bind it before using it (**Binding the pushed artifact** in `REFERENCE.md`). `closedByPullRequestsReferences` is **not** the lookup: it stays empty for a pull request merged into a non-default base.
- **Approved revision** — the three facts of **Which revision the label approved** in `REFERENCE.md`, read before the claim:

  ```bash
  # Who set the lifecycle label, and when — the approval. $label is the ready (or changes-requested) label string.
  gh api "repos/{owner}/{repo}/issues/$n/timeline" --paginate \
    --jq "[.[] | select(.event == \"labeled\" and .label.name == \"$label\")] | last | {login: .actor.login, id: .actor.id, at: .created_at}"

  # Every revision of the body, newest first. `diff` is the WHOLE text of that revision, and with
  # includesCreatedEdit the oldest node is the body as it was filed.
  gh api graphql -F o='{owner}' -F r='{repo}' -F n="$n" -f query='
    query($o: String!, $r: String!, $n: Int!) {
      repository(owner: $o, name: $r) { issue(number: $n) {
        author { login } lastEditedAt includesCreatedEdit
        userContentEdits(first: 100) { nodes { editedAt editor { login } diff } }
      } }
    }'
  ```

  No `lastEditedAt`, or one older than the label event → the body is the approved text. Otherwise the approved revision is the **newest node whose `editedAt` is not after the label event**, and every later node is judged by its `editor` — `repos/{owner}/{repo}/collaborators/<login>/permission`, as author authority says.

- **Label sync** — if the repo mirrors labels to Linear, that is the **integration's** job; the agent writes only the GitHub side. Never double-write.
