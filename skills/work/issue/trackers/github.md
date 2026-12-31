# Tracker — GitHub

Apply [The forge and its host](../REFERENCE.md#the-forge-and-its-host) first.
For each call supply fresh evidence keyed by route (`native`, `gh`). Omit forbidden or unsupported routes, including incomplete pagination. Hold on denial or conflict. Set `approved` for this operation only and `revision` to the confirmed fingerprint. Use `choose retry` for a permitted retry after reconciliation. Commands illustrate the CLI route.

```sh
# github-route:begin
choose() {
  [ "$#" = 0 ] || [ "$1:${result-}" = retry:absent ] || return 1
  jq -ers --argjson a "$bound" --argjson d "$destination" --arg r "$revision" --arg ok "$approved" '
    select(length==1)[] | select($r!="" and $ok=="yes" and all(.[];
      .actor==$a and .repoId==$d.id and .qualified==$d.qualified
      and .permission==true and .revision==$r))
    | if .native then "native" elif .gh then "gh" else empty end'
}
# github-route:end
```

- **Availability** — `gh repo view "$qualified" --json nameWithOwner`. Report the actual cause on failure.
- **Create** — `gh issue create --repo "$qualified" --title <t> --body-file <f> [--label <l>] [--assignee <a>] [--milestone <m>] [--project <p>]`. Omit deferred hand-off labels per [Relations](../REFERENCE.md#relations).
- **Read one issue** — `gh issue view --repo "$qualified" <n> --json title,body,labels,assignees,state` (add `--comments` for the discussion). Every **update** starts here: re-read the live body before editing it, never edit from a remembered one.
- **Update** — `gh issue edit --repo "$qualified" <n> [--title …] [--body-file …] [--add-label …] [--milestone …]`; close with `gh issue close --repo "$qualified" <n>`.
- **Search/list** — `gh issue list --repo "$qualified" --search <q> --state <s>`.
- **Catalogs** — `gh label list --repo "$qualified" --limit 1000 --json name,description,color` or `gh api --hostname "$host" "repos/$repository/labels" --paginate`. The default 30 truncates template checks. Page at the limit. Use `gh api --hostname "$host" "repos/$repository/milestones" --paginate`. Match projects in the owner’s `GH_HOST="$host" gh project list --owner "${repository%%/*}"`.
- **Issue templates** — detect `.github/ISSUE_TEMPLATE/*.md` **and** `*.yml` (forms) and fill them per **Issue templates** in `REFERENCE.md`, which is tracker-neutral — nothing in it is GitHub-only except the `--template` note.

## Recovering a create without an ID

For native readback supply all REST-shaped pages at `match-pages`. Give each dispatch a unique `attempt` ID. Set `absence_for` to that ID only with independent proof of no effect for that dispatch. Missing or stale proof and empty pages alone never permit replay.

```sh
# github-recover:begin
same_github || exit 1
pages=$(gh api --hostname "$host" --paginate "repos/$repository/issues?state=all") || exit 1
# match-pages
result=$(printf '%s\n' "$pages" | jq -ers --arg attempt "${attempt-}" --arg proof "${absence_for-}" --argjson a "$bound" --argjson d "$destination" --arg t "$title" --rawfile b "$file" '
  select(length>0 and all(type=="array")) | add
  | select(length==(unique_by(.number)|length) and all(
      (.number|type=="number" and .>0 and floor==.) and .html_url==($d.webUrl+(if .pull_request then "/pull/" else "/issues/" end)+(.number|tostring)) and
      (if .pull_request then .pull_request.html_url==.html_url else
        (.user.id|type=="number" and .>0) and (.title|type=="string") and has("body") and (.body==null or (.body|type=="string")) end)))
  | map(select(.pull_request==null and .user.id==$a.id and .title==$t and .body==$b))
  | if length==1 then .[0].number elif length==0 and $attempt!="" and $proof==$attempt then "absent" else empty end') || exit 1
echo "$result"
# github-recover:end
```

## Relations

### Sub-issues

Create children, then link them. Read the child’s database ID with `gh api --hostname "$host" "repos/$repository/issues/$n" --jq .id`. Pass `sub_issue_id` as a number with `-F`.

```bash
# add a child to a parent
gh api --hostname "$host" --method POST "repos/$repository/issues/$parent/sub_issues" -F sub_issue_id="$child_db_id"

# list a parent's sub-issues
gh api --hostname "$host" "repos/$repository/issues/$parent/sub_issues"

# remove one (note the singular path segment: sub_issue)
gh api --hostname "$host" --method DELETE "repos/$repository/issues/$parent/sub_issue" -F sub_issue_id="$child_db_id"
```

Add `-F replace_parent=true` to reparent a child that already has a parent. Reprioritize with `PATCH .../issues/{parent}/sub_issues/priority` (`sub_issue_id` + `after_id`/`before_id`).

Read a child's parent back with the query below. It is the planned one only by node `id`: a number alone matches a same-numbered issue in another repository, since a parent may live there.

### Prerequisites

Exhaust pages before inferring absence. The query below shows the first page.

`B` blocked by `A` is GraphQL's `addBlockedBy`, which takes **node ids** (`gh issue view --repo "$qualified" <n> --json id --jq .id`), not numbers. `removeBlockedBy` takes the same input.

```bash
gh api --hostname "$host" graphql -f query='mutation($i:ID!,$b:ID!){addBlockedBy(input:{issueId:$i,blockingIssueId:$b}){issue{number}}}' -f i="$dependent_node_id" -f b="$prerequisite_node_id"

# read back B's prerequisites and parent; compare each by node id
gh api --hostname "$host" graphql -f query='query($o:String!,$r:String!,$n:Int!){repository(owner:$o,name:$r){issue(number:$n){parent{id number} blockedBy(first:50){nodes{id number}}}}}' -F o="${repository%%/*}" -F r="${repository#*/}" -F n="$dependent"
```
