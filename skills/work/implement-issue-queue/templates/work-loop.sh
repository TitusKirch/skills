#!/bin/sh
# The implement loop's fixed procedures, one command each. It reads the config through the
# resolve-config.sh beside it; run it inside the repository being worked on.
#
#   work-loop.sh skill <resolveConflictsWith | diagnoseWith>
#       The skill that call drives; nothing where the repo switched the call off.
#   work-loop.sh feedback
#       pr | issue: where the loops write their round-by-round output.
#   work-loop.sh approved <github | gitlab> <issue> <approved | changesRequested | rerun>
#       The approval and the revision it covers, as JSON. The last argument is the label the
#       issue is claimed from, or `rerun` for an explicit re-run of a blocked issue.
#   work-loop.sh select
#       GitHub: {truncated, withheld, queue}, both lists in working order. Exit 3: the config
#       leaves the loop no input label.
#   work-loop.sh partition
#       The same, without `truncated`, from the issue lists (JSON arrays) on stdin.
#   work-loop.sh worker
#       The worker an issue gets, from its approved revision on stdin: {"start":"today"},
#       {"start":"run"|"hard","worker":…} or {"hold":…}.
#   work-loop.sh queue-base <pr.base>
#       The base a queued pull request opens against. Two or more queue branches open: pr.base,
#       and `ambiguous` with their names on stderr.
#   work-loop.sh issue-range <branch> <tracker> <reference> [<since>] [<store dir>]
#       The issue's own commits on origin/<branch>, oldest first. <since> may be empty.
#   work-loop.sh keep-work <branch> <path-safe ref> [<store dir>]
#       Moves this run's unpushed work commits onto ai/kept/<ref> and off <branch>.
#
# A failed read exits non-zero and prints no verdict: it is never a default, an empty queue or
# "no artifact". Exit 2 is a call it cannot serve.

usage() {
  sed -n '2,29p' "$0" | sed 's/^# \{0,1\}//' >&2
  exit 2
}

# The resolved config, `{}` where the repo has none.
config() {
  resolved=$(sh "$(dirname "$0")/resolve-config.sh") || exit $?
  [ -n "$resolved" ] || resolved='{}'
}

# A label that is switched off prints nothing, an absent one its default.
label() {
  printf '%s' "$resolved" | jq -r --arg k "$1" --arg d "${2-}" '
    (if (.work | type) == "object" then .work.labels[$k] else null end)
    | if . == false then "" else . // $d end'
}

# Issue lists on stdin, one array per page or per input label, into one queue. The search
# already matched the input labels, so they are not matched again here. A label is an object
# with a name on GitHub, which ignores its case, and a bare string on GitLab, which does not.
partition() {
  jq -sc --argjson c "$resolved" --arg ready "$ready" \
    --arg working "$working" --arg blocked "$blocked" \
    --arg triage "$triage" --arg refining "$refining" --arg awaiting "$awaiting" '
    def is($l): if type == "object" then (.name | test("\\A\\Q\($l)\\E\\z"; "i")) else . == $l end;
    def has($set): any(.labels[]; any(is($set[] | select(. != "")); .));
    (if ($c.work | type) == "object" then $c.work.priorityLabels else null end
      // ["urgent", "high", "medium", "low"]) as $ladder
    | if length == 0 or any(type != "array") then error("no issue list on stdin") else add end
    | unique_by(.number // .iid)
    | map(select(has([$working, $blocked]) | not))
    | if $ready == "" then map(select(has([$refining, $awaiting]) | not)) else . end
    | sort_by([(. as $i | $ladder | map(. as $l | $i | has([$l])) | index(true) // length),
               (.createdAt // .created_at // ""), (.number // .iid)])
    | {withheld: map(select(has([$triage, $refining, $awaiting]))),
       queue: map(select(has([$triage, $refining, $awaiting]) | not))}'
}

inputs() {
  config
  ready=$(label approved 'ai: approved') && chreq=$(label changesRequested 'ai: changes requested') &&
    working=$(label implementing 'ai: implementing') && blocked=$(label blocked 'ai: blocked') &&
    triage=$(label needsTriage) && refining=$(label refining) && awaiting=$(label awaitingApproval) || exit 1
  if [ -z "$ready$chreq" ]; then
    echo "work-loop: labels.approved and labels.changesRequested are both off, so nothing is eligible: a config problem, not an empty queue" >&2
    exit 3
  fi
}

verb=${1-}
[ $# -eq 0 ] || shift
case $verb in
skill)
  case ${1-} in
  resolveConflictsWith) default=resolving-merge-conflicts ;;
  diagnoseWith) default=diagnosing-bugs ;;
  *) usage ;;
  esac
  config
  # Asked by presence: an explicit null switches the call off, an absent key does not.
  [ "$resolved" != '{}' ] || { echo "$default"; exit 0; }
  printf '%s' "$resolved" | jq -r --arg k "$1" --arg d "$default" '
    if (.work | type) == "object" and (.work | has($k)) then .work[$k] | select(. != null and . != false)
    else $d end'
  ;;

feedback)
  config
  [ "$resolved" != '{}' ] || { echo pr; exit 0; }
  printf '%s' "$resolved" | jq -r '
    (if (.work | type) == "object" then .work else {} end)
    | .feedback // (if (.branch // "worktree") == "worktree" then "pr" else "issue" end)'
  ;;

approved)
  # A read piped into jq has to fail with the read, which takes pipefail. Nothing else here does.
  [ -n "${BASH_VERSION-}" ] || exec bash "$0" approved "$@"
  tracker=${1-} n=${2-} iid=${2-} rerun=
  [ -n "$n" ] || usage
  config
  set -eo pipefail
  case ${3-} in
  approved) label=$(label approved 'ai: approved') ;;
  changesRequested) label=$(label changesRequested 'ai: changes requested') ;;
  rerun)
    label=$(label approved 'ai: approved')
    rerun=$(label changesRequested 'ai: changes requested')
    [ -n "$rerun" ] || rerun=$label
    ;;
  *) usage ;;
  esac
  case $tracker in
  github)
# approved-revision:begin
# $n is the issue number, $label the label that opened it for the loop (ready, or
# changes-requested on a re-work). On an explicit re-run of a blocked issue, and in a review,
# $label is the approved label and $rerun the changes-requested one. Prints one JSON verdict.
approved_revision() {
  # 1. The approval: who set the label last, and when. The label events are merged over ALL
  #    pages first — with --paginate a filter runs once per page, so a `last` inside it is
  #    the last of each page, not of the issue. A label that was taken off again approves
  #    nothing — except on a re-run or in a review, where a claim took it off: there the
  #    last time either opening label was set is the approval.
  approval=$(gh api "repos/{owner}/{repo}/issues/$n/timeline" --paginate \
    --jq ".[] | select(.event == \"labeled\" or .event == \"unlabeled\")
          | {event, name: .label.name, login: .actor.login, id: .actor.id, at: .created_at}" |
    jq -sc --arg want "$label" --arg rerun "${rerun-}" '
      def is($l): $l != "" and (.name | test("\\A\\Q\($l)\\E\\z"; "i")); # GitHub ignores case
      map(select(is($want) or is($rerun)))
      | if $rerun != "" then map(select(.event == "labeled")) else . end
      | sort_by(.at) | last // {} | if .event == "labeled" then {login, id, at} else empty end') || return 1
  [ -n "$approval" ] || { echo '{"approved":"none","why":"no standing label event for this label"}'; return 0; }

  # 2. Every revision of the body, over all pages. 100 is the page size, not the limit.
  history=$(gh api graphql --paginate -F o='{owner}' -F r='{repo}' -F n="$n" -f query='
    query($o: String!, $r: String!, $n: Int!, $endCursor: String) {
      repository(owner: $o, name: $r) { issue(number: $n) {
        body lastEditedAt
        userContentEdits(first: 100, after: $endCursor) {
          totalCount pageInfo { hasNextPage endCursor }
          nodes { editedAt deletedAt editor { login } diff }
        }
      } }
    }' --jq '.data.repository.issue' |
    jq -sc '{body: .[0].body, lastEditedAt: .[0].lastEditedAt, total: .[0].userContentEdits.totalCount,
             edits: (map(.userContentEdits.nodes) | add | sort_by(.editedAt) | reverse)}') || return 1

  # 3. The verdict. `diff` is documented as a summary of a change; it has been the whole text
  #    of a revision wherever it was looked at. So it is taken for the text only where that
  #    can be shown — the newest revision IS the body — and never where a revision is
  #    missing, deleted or empty. What cannot be shown is "unreadable", which is a stop.
  printf '%s' "$history" | jq -c --argjson approval "$approval" '
    . as $i
    | ($i.edits | map(select(.editedAt > $approval.at))) as $later
    | if $i.lastEditedAt == null or ($later | length) == 0 then
        {approved: "current", text: $i.body, approval: $approval, later: []}
      elif ($i.edits | length) != $i.total then
        {approved: "unreadable", why: "the edit history is incomplete: \($i.edits | length) of \($i.total) revisions", approval: $approval}
      elif $i.edits[0].deletedAt != null or $i.edits[0].diff != $i.body then
        {approved: "unreadable", why: "the edit history does not hold the revisions in full", approval: $approval}
      else
        ($i.edits | map(select(.editedAt <= $approval.at)) | first) as $was
        | if $was == null then
            {approved: "unreadable", why: "no revision from before the approval is on record", approval: $approval}
          elif $was.deletedAt != null or ($was.diff // "") == "" then
            {approved: "unreadable", why: "the approved revision was deleted or is empty", approval: $approval}
          else
            {approved: "revision", text: $was.diff, approval: $approval,
             later: ($later | reverse | map({at: .editedAt, editor: (.editor.login // null), deleted: (.deletedAt != null), text: .diff}))}
          end
      end'
}
approved_revision
# approved-revision:end
    ;;
  gitlab)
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
    ;;
  *) usage ;;
  esac
  ;;

select)
  inputs
  search=
  if [ -n "$ready" ]; then
    search="label:\"$ready\"${chreq:+,\"$chreq\"}" # a comma is OR inside one qualifier
  else
    for off in "$working" "$blocked" "$refining" "$awaiting"; do
      [ -z "$off" ] || search="$search${search:+ }-label:\"$off\""
    done
  fi
  # Without --limit gh stops at 30 rows, silently. A full page may still be a prefix.
  issues=$(gh issue list --state open --limit 1000 --search "$search" --json number,title,labels,createdAt) || exit 1
  rows=$(printf '%s' "$issues" | jq length) || exit 1
  split=$(printf '%s' "$issues" | partition) || exit 1
  printf '%s' "$split" | jq -c --argjson rows "$rows" '{truncated: ($rows >= 1000)} + .'
  ;;

partition)
  inputs
  partition
  ;;

worker)
  config
  entry=$(printf '%s' "$resolved" | jq -c '.agents["implement-issue"] // null') || exit 1
  [ "$entry" != null ] || { echo '{"start":"today"}'; exit 0; }
  # Counted on every line, fenced or not: a fenced example may select hard, never hide an entry.
  asked=$(tr -d '\r' | awk '
    /^- \*\*agent-decided: Implement: hard\.\*\*/ { n++ }
    END { print n + 0 }') || exit 1
  printf '%s' "$entry" | jq -c --argjson n "$asked" '
    if $n > 1 then {hold: "the approved brief carries \($n) Implement: hard entries"}
    elif $n == 0 then {start: "run", worker: .run}
    elif .hard then {start: "hard", worker: .hard}
    else {hold: "the approved brief carries Implement: hard and agents.implement-issue names no hard worker"}
    end'
  ;;

queue-base)
  base=${1-}
  [ -n "$base" ] || usage
  # A fork can push a branch of that name; its pull request is not a queue. No list
  # reaches the limit: gh cuts before the filter, so a lower one could hide a second queue.
  found=$(gh pr list --state open --base "$base" --limit 2147483647 --json headRefName,isCrossRepository \
    --jq '[.[] | select((.isCrossRepository | not) and (.headRefName | startswith("ai/queue-"))) | .headRefName] | unique') || exit 1
  case $(printf '%s' "$found" | jq -r 'if type == "array" then length else "unreadable" end' 2>/dev/null) in
  1) printf '%s' "$found" | jq -r '.[0]' ;;
  0) printf '%s\n' "$base" ;;
  '' | unreadable)
    echo "work-loop: the open pull requests could not be read" >&2
    exit 1
    ;;
  *)
    printf '%s' "$found" | jq -r '"ambiguous: " + join(" ")' >&2
    printf '%s\n' "$base"
    ;;
  esac
  ;;

issue-range)
  [ $# -ge 3 ] || usage
  name=$1 tracker=$2 n=$3 since=${4-} dir=${5-}
# issue-range:begin
# Run as ONE command. $name is the shared branch; $tracker the resolved tracker; $n the issue
# as its commits reference it: the number (github, gitlab), the key (linear), the issue file's
# repo-relative path (local); $dir the store's repo-relative directory under tracker: local,
# empty otherwise; $since the head the previous verdict named, empty for the issue's whole
# range. Prints the range oldest first: its last line is the issue head, nothing is no range.
# A commit is the issue's when its footer — the message's last paragraph, after the subject,
# every line a trailer — has a line that IS the reference: `Refs #42`, `Refs ENG-42` or the
# earlier bare `ENG-42`, `Refs <path>`. The reference anywhere in the body is prose.
dir=${dir#./}; dir=${dir%/}
[ -n "$n" ] || { echo "stop: no issue reference" >&2; exit 1; }
alt=
case $tracker in                                   # the issue's reference line, whole
github | gitlab) ref="Refs #$n" ;;
linear) ref="Refs $n"; alt=$n ;;                   # alt: the bare key earlier hand-offs carry
local) [ -n "$dir" ] || { echo "stop: tracker local without a store directory" >&2; exit 1; }
  ref="Refs $n" ;;
*) echo "stop: no reference format for tracker '$tracker'" >&2; exit 1 ;;
esac
tip=$(git rev-parse -q --verify "refs/remotes/origin/$name") || { echo "stop: no origin/$name" >&2; exit 1; }
commits=$(git rev-list --reverse -F --grep="${alt:-$ref}" "${since:+$since..}$tip") || { echo "stop: cannot list origin/$name" >&2; exit 1; }
for c in $commits; do
  msg=$(git show -s --format=%B "$c") || { echo "stop: cannot read $c" >&2; exit 1; }
  printf '%s\n' "$msg" | ref=$ref alt=$alt awk '
    { sub(/[[:space:]]+$/, "") }
    $0 == "" { k = 0; next }
    k == 0 { paras++ }
    { line[++k] = $0 }
    END {
      if (paras < 2) exit 1                        # a subject alone has no footer
      for (i = 1; i <= k; i++) {
        l = line[i]
        if (l == ENVIRON["ref"] || (ENVIRON["alt"] != "" && l == ENVIRON["alt"])) { hit = 1; continue }
        if (l ~ /^[A-Za-z][A-Za-z0-9-]*(: | #)/ || l ~ /^BREAKING CHANGE: / || l ~ /^Refs [^[:space:]]/) continue
        if (i > 1 && l ~ /^[[:space:]]/) continue  # a trailer value carried onto the next line
        exit 1                                     # prose: the last paragraph is body, no footer
      }
      exit !hit
    }'
  case $? in 0) ;; 1) continue ;; *) echo "stop: cannot read $c" >&2; exit 1 ;; esac  # 1: not in the footer
  if [ "$tracker" = local ]; then                  # touches nothing outside the store: a transition
    git diff-tree --quiet --no-commit-id -r "$c" -- ":(top)" ":(top,exclude,literal)$dir/" >/dev/null
    case $? in 0) continue ;; 1) ;; *) echo "stop: cannot read $c" >&2; exit 1 ;; esac
  fi
  echo "$c"
done
# issue-range:end
  ;;

keep-work)
  [ $# -ge 2 ] || usage
  name=$1 ref=$2 dir=${3-}
# keep-work:begin
# Run as ONE command. $name is the shared branch, $ref this issue's path-safe ref (as the issue
# lock spells it), $dir the store's repo-relative directory under tracker: local
# (trackers/local.md), empty otherwise — under tracker: local with the store lock already held.
# Every `stop:` exits 1 before the branch has moved.
kept="ai/kept/$ref"
dir=${dir#./}; dir=${dir%/}
base=$(git merge-base HEAD "origin/$name") || { echo "stop: no fork point with origin/$name"; exit 1; }
range=$(git rev-list --reverse "$base..HEAD") || { echo "stop: cannot list $base..HEAD"; exit 1; }
merges=$(git rev-list --min-parents=2 "$base..HEAD") || { echo "stop: cannot list $base..HEAD"; exit 1; }
[ -z "$merges" ] || { echo "stop: a merge commit in the range:" $merges; exit 1; }
store=
if [ -n "$dir" ]; then
  for c in $range; do                                # store, work or mixed, oldest first
    # git's own literal pathspec match, never a parse of its display: a name git quotes
    # (`tâches/…`, a quote in it) has no prefix left to compare. 0 untouched · 1 touched.
    git diff-tree --quiet --no-commit-id -r "$c" -- ":(top,literal)$dir/" >/dev/null
    case $? in 0) in= ;; 1) in=1 ;; *) echo "stop: cannot read $c"; exit 1 ;; esac
    git diff-tree --quiet --no-commit-id -r "$c" -- ":(top)" ":(top,exclude,literal)$dir/" >/dev/null
    case $? in 0) out= ;; 1) out=1 ;; *) echo "stop: cannot read $c"; exit 1 ;; esac
    [ -z "$in" ] || [ -z "$out" ] || { echo "stop: $c touches the store and other paths"; exit 1; }
    [ -z "$in" ] || store="$store $c"
  done
fi
if git rev-parse -q --verify "refs/heads/$kept" >/dev/null; then   # kept by an earlier stop
  extra=$(git cherry HEAD "$kept") || { echo "stop: cannot compare $kept with HEAD"; exit 1; }
  if printf '%s\n' "$extra" | grep -q '^+'; then echo "stop: $kept holds commits HEAD lacks"; exit 1; fi
  git branch -f "$kept" HEAD || { echo "stop: cannot move $kept"; exit 1; }
else
  git branch "$kept" HEAD || { echo "stop: cannot create $kept"; exit 1; }
fi
[ "$(git rev-parse -q --verify "refs/heads/$kept")" = "$(git rev-parse HEAD)" ] \
  || { echo "stop: $kept does not hold HEAD"; exit 1; }
git reset -q --keep "$base" || { echo "stop: the reset was refused"; exit 1; }  # local only
for c in $store; do                                  # the tracker's state back on <name>, in order
  git cherry-pick "$c" >/dev/null 2>&1 || {
    git cherry-pick --abort 2>/dev/null; git reset -q --keep "$kept"
    echo "stop: replaying $c failed; $name is back at $kept"; exit 1
  }
done
echo "kept $kept at $(git rev-parse "$kept"); $name at $(git rev-parse HEAD)"
# keep-work:end
  ;;

*) usage ;;
esac
