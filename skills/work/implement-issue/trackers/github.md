# Tracker — GitHub

Apply [GitHub plan comments](../REFERENCE.md#github-plan-comments) before using body rules. A verified selection supplies the brief.

First apply [The forge and its host](../REFERENCE.md#the-forge-and-its-host). CLI examples follow. For native reads see `--github FILE` in work-loop.sh. Pass it before the verb. For unsupported calls require equivalent verified operations or hold.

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

## Shared-branch handoff

With both labels enabled, verify the comment and transition separately. Before each pass fetch the shared `branch`, repeat forge, authority, hold and lease checks and confirm the same approval and approved revision.

Recheck edits since push and their authors. Stop on uncertain authority or further drift and repeat preflight. Save the verified current body to `brief` with `jq -j .body` so trailing newlines survive. Report edits and proceed with the original brief record. A new human `Decided` entry [goes to review](../REFERENCE.md#after-the-push-or-on-a-confirmation). Only a new confirmation uses a fresh record.

Use a fresh shell with the original [forge bindings, `actor` and `same_github`](../REFERENCE.md#the-forge-and-its-host).

- Set `binding` from intake, empty for no selection. Define `current_plan` to repeat the lookup with fresh evidence and the intake `expected` (JSON `null` for none). Fail on lookup errors. Print only the verified binding, empty for none. Keep the report in `brief`.
- Keep issue number `n`, issue `head` and exact handoff `file` (no final newline). Retain a returned comment `id`, otherwise leave it empty. Exclude earlier rounds by claim time. A same-account edit this round could have removed the head.
- Set `owner` to the worker run. For `treeRun` use that run unless the serial drain holds this tree. Then use its verified run ID from the assignment. Never infer ownership from a lock. Set `lock` to worklock.sh and `loop` to work-loop.sh.
- Set `lifecycle` to a JSON array of enabled lifecycle labels only, `doing` and `waiting` to the resolved labels, `claim` to the implementing label event ID and `assignment` to the proven lease addition event ID or empty.

```sh
# handoff:begin
set -eu
trap 'echo "unresolved handoff" >&2' EXIT
api() { gh api --hostname "$host" "$@"; }
issue=repos/$repository/issues/$n
refresh() {
  sh "$lock" heartbeat tree "$treeRun" "$n"
  sh "$lock" heartbeat "implement:$n" "$owner" "$n"
  same_github && [ "$approved" = yes ] || exit 1
  range=$(sh "$loop" issue-range "$branch" github "$n")
  [ -n "$head" ] && [ "$(printf '%s\n' "$range" | tail -1)" = "$head" ] || exit 1
  recorded=$(sed -n 's/^Plan binding: //p' "$file")
  [ "$recorded" = "$binding" ] || exit 1
  selected=$(current_plan) || exit 1
  [ "$selected" = "$recorded" ] || exit 1
  events=$(api "$issue/events" --paginate)
  since=$(printf '%s\n' "$events" | jq -es --arg c "$claim" --arg d "$doing" --argjson a "$bound" '
    select(length>0 and all(type=="array")) | add
    | map(select(.event=="labeled" and (.label.name|ascii_downcase)==($d|ascii_downcase)))
    | last | select(.actor.id==$a.id and (.id|tostring)==$c) | .created_at | fromdateiso8601')
  live=$(api "$issue")
  state=$(printf '%s\n' "$live" | jq -er --argjson labels "$lifecycle" --rawfile b "$brief" --argjson n "$n" --arg d "$doing" --arg w "$waiting" '
    select(.number==$n and .state=="open" and .body==$b and (.assignees|type=="array")) |
    [.labels[].name|ascii_downcase|select(IN($labels[]|ascii_downcase))]
    | select(length==1) | .[] | select(.==($d|ascii_downcase) or .==($w|ascii_downcase))')
}
refresh
comments() {
  if [ -n "${id:-}" ]; then
    row=$(api "repos/$repository/issues/comments/$id") || return 1
    printf '[%s]\n' "$row"
  else
    api "$issue/comments" --paginate
  fi
}
match() {
  pages=$(comments) || return 1
  printf '%s\n' "$pages" | jq -esr --argjson a "$bound" --argjson l "$live" --argjson since "$since" --arg id "${id:-}" --rawfile b "$file" --arg h "$head" '
    select(length>0 and all(type=="array") and ($b|contains($h))) | add
    | select(all((.issue_url==$l.url and .issue_url!=null) and (.id|type=="number" and .>0) and (.user.id|type=="number") and (.body|type=="string")))
    | map(select(.user.id==$a.id and ((.body|contains($h)) or (.updated_at!=null and .updated_at!=.created_at)))
        | select((.created_at|fromdateiso8601)>=$since))
    | if length==0 and $id=="" then "missing"
      elif length==1 and .[0].body==$b and ($id=="" or (.[0].id|tostring)==$id) then "found"
      else error("uncertain comment") end'
}
result=$(match)
if [ "$result" = missing ]; then
  refresh
  [ "$state" = "$(printf %s "$doing" | tr A-Z a-z)" ]
  body=$(cat "$file")
  reply=$(api "$issue/comments" -X POST -f "body=$body")
  id=$(printf '%s\n' "$reply" | jq -er '.id|numbers|select(.>0)')
  echo "comment $id"
  result=$(match)
  [ "$result" = found ]
fi
echo "handoff confirmed"
refresh
patch=$(printf '%s\n' "$events" | jq -ces --argjson l "$live" --argjson a "$bound" --arg e "$assignment" --arg d "$state" --arg w "$waiting" '
  add | map(select(.assignee.id==$a.id)) | last as $last
  | ($last.event=="assigned" and ($last.id|tostring)==$e) as $remove
  | {labels:[$l.labels[].name|if ascii_downcase==$d then $w else . end],
     assignees:[$l.assignees[].login|select(.!=$a.login or ($remove|not))]}')
if [ "$state" = "$(printf %s "$doing" | tr A-Z a-z)" ]; then
  printf '%s\n' "$patch" | api "$issue" -X PATCH --input - >/dev/null
  refresh
fi
printf '%s\n' "$live" | jq -e --argjson p "$patch" '
  ([.labels[].name]|sort)==($p.labels|sort) and ([.assignees[].login]|sort)==($p.assignees|sort)' >/dev/null
trap - EXIT
echo awaitingReview
# handoff:end
```

On interruption read back immediately. Report the last confirmed effect. Stop dependent work on uncertainty. Repeat only proven missing, authorized effects. Never retry assignment alone.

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
