# Tracker — GitHub (`gh`)

The **GitHub** branch of `work-review` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `github`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

Every write is a label move, and they mirror the implement loop's own **Tracker — GitHub (`gh`)** recipe — `gh issue edit <n> --add-label … --remove-label …`, with `--add-assignee` on the lease and `--remove-assignee` where the reconcile drops it. Which labels those are, and which the review never writes, is **What the review writes** in `REFERENCE.md`.

**Approved revision** — what the requirements are when the body was edited after the label (**Author authority** in `REFERENCE.md`). The label event is the approval; the edit history holds every revision in full:

```bash
gh api "repos/{owner}/{repo}/issues/$n/timeline" --paginate \
  --jq "[.[] | select(.event == \"labeled\" and .label.name == \"$label\")] | last | {login: .actor.login, id: .actor.id, at: .created_at}"

gh api graphql -F o='{owner}' -F r='{repo}' -F n="$n" -f query='
  query($o: String!, $r: String!, $n: Int!) {
    repository(owner: $o, name: $r) { issue(number: $n) {
      author { login } lastEditedAt includesCreatedEdit
      userContentEdits(first: 100) { nodes { editedAt editor { login } diff } }
    } }
  }'
```

`$label` is the label that opened the issue for the implement loop (`ready`, or `changes-requested` on a re-work). `diff` is the whole text of a revision, newest first; the approved one is the newest whose `editedAt` is not after the label event, and every later node is judged by its `editor`.
