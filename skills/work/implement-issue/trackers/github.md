# Tracker — GitHub (`gh`)

First apply [The forge and its host](../REFERENCE.md#the-forge-and-its-host). Use only `gh`.

- **Lifecycle** — labels are case-insensitive. Read `gh issue view --repo "$qualified" <n> --json number,state,labels,assignees`. Use one `gh api --hostname "$host" -X PATCH "repos/$repository/issues/<n>" --input <json-file>` for labels and any [lease assignment](../REFERENCE.md#lease-assignee). Preserve unrelated labels and assignees. Read back those fields and check all event pages for intervening assignments. Separate events alone cannot prove a common write on recovery.
- **Dependencies** — GraphQL `blockedBy` / `parent` (**Dependency ordering** in `REFERENCE.md`).
- **Mutex** — use the `mutex: <group>` labels from the existing `gh issue list --repo "$qualified" --json …,labels` read (**Parallel-batch mutex** in `COORDINATION.md`).
- **Eligible** — `sh "$skill/templates/work-loop.sh" select` (**Selection query**).
- **PR link** — [check the closing declaration](#closing-declaration) even on non-default bases. GitHub only links and auto-closes through this keyword on the default branch. The issue owns the lifecycle.
- **Reconcile** — bind timeline candidates per **Binding the pushed artifact**. `closedByPullRequestsReferences` misses non-default bases.
- **Approved revision** — the three facts of **Which revision the label approved** in `REFERENCE.md`, read before the claim by one command. Its last argument is the label the issue is claimed from, `approved` or `changesRequested`, or `rerun` on an explicit re-run of a blocked issue and before `approved` is set back:

  ```sh
  sh "$skill/templates/work-loop.sh" approved github <n> approved
  ```

  Check `approval.login` and any `approval.opened.login` via `repos/{owner}/{repo}/collaborators/<login>/permission` per **Author authority**.

  - `current` → unchanged since approval. Use the body.
  - `revision` → start at approved `text`. In order, apply only each authorized `later` editor's delta against the preceding revision. Missing or unauthorized `editor` adds nothing.
  - `unreadable` → escalate and comment which revision is missing, summarized or deleted. Never substitute newer text.
  - `none` → no standing label (neither opening label ever added on a re-run). Ineligible. On `implementing` follow step 3's resume stop.
  - Nonzero → failed read. Leave the issue untouched before claim.

- **Label sync** — write only GitHub. The integration handles any Linear mirror.

## Closing declaration

For an open GitHub `worktree` PR resolving one [bound issue](../REFERENCE.md#binding-the-pushed-artifact), pass a standalone `Closes #N` explicitly to `pull-request` or the CLI. Keep it through every body edit. Leave partial work, related issues (`Refs`), rollups and commit footers alone.

Check the live body before `awaitingReview`, including confirmation and recovery. Under the issue lock set `mode=verify`, the bound PR number `pr`, `pr_repo` (host/owner/repo), resolved GitHub issue number `n`, branch issue `ref` (normally `n`, the exact key for Linear) and `expected` (the JSON fields below with the bound full head, base, draft state and intended body). For recovery use the binding snapshot. Stop on ambiguous markup or competing closing targets.

Only an implementing worker authorized to edit its own PR may set `mode=repair` once for a clear omission. Recheck binding and destination first. Set `actor` to the verified non-bot login from `gh api --hostname "$host" user --jq .login` for repair, empty for verification. Check the live snapshot before every replacement. Never overwrite conflicting or intervening edits. Reconcile only verifies.

````sh
# closing-declaration:begin
if [ "$(jq -rn '"x"')" != x ]; then
  jq() { command jq -b "$@"; }
  [ "$(jq -rn '"x"')" = x ] || exit 1
fi
check_pr() {
  live=$(gh pr view "$pr" --repo "$pr_repo" --json number,author,state,headRefName,headRefOid,baseRefName,isCrossRepository,isDraft,body) || return 1
  printf '%s\n' "$expected" "$live" | jq -es --arg n "$n" --arg pr "$pr" --arg ref "$ref" '
    length == 2 and .[0] == .[1] and ($n|test("^[1-9][0-9]*$")) and (.[0] |
      .state == "OPEN" and (.number|tostring) == $pr and .isCrossRepository == false and
      (.headRefOid|test("^[0-9a-f]{40}([0-9a-f]{24})?$")) and (.isDraft|type) == "boolean" and
      (.baseRefName|type == "string" and length > 0) and (.body|type) == "string" and
      $ref != "" and (.headRefName|startswith("ai/"+$ref+"-")))' >/dev/null
}
check_pr || exit 1
next=$(printf %s "$live" | jq -ecr --arg mode "$mode" --arg n "$n" --arg actor "$actor" '
  def targets: [scan("\\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)[\\s:]+\\S*(?:#|/(?:issues|pull)/)\\d+"; "i")];
  def visible: gsub("\r\n?"; "\n")
    | gsub("(?m)<!--.*?-->|^ {0,3}(?<f>~~~+|```+)(?![`~])[^\n]*\n.*?^ {0,3}\\k<f>[ \t]*$|(?<!`)`[^`\n]+`(?!`)"; "."; "m")
    | if test("(?m)<!--|-->|`|^ {0,3}~~~|</?(pre|code|script|style|textarea)\\b"; "i")
      then error("uncertain markup") else . end;
  . as $old | ("Closes #"+$n) as $line
  | if (.body|targets) == [] and $mode == "repair" and $actor != "" and .author.login == $actor
    then .body += "\n\n"+$line else . end
  | (.body|visible) as $text
  | if ($text|targets) != [$line] or ($text|split("\n")|index($line)) == null then error("missing or ambiguous closure")
    elif . == $old then "ok" else . end') || exit 1
if [ "$next" != ok ]; then
  expected=$next
  text=$(printf %s "$expected" | jq -er .body) || exit 1
  status=0
  printf %s "$text" | gh pr edit "$pr" --repo "$pr_repo" --body-file - || status=$?
  check_pr || exit 1
  exit "$status"
fi
# closing-declaration:end
````

Nonzero → stop before advancing. Preserve landed work, report the discrepancy and follow the existing recovery rules. Reconcile leaves the lease untouched. A read before replacement narrows the race but cannot make the write conditional.
