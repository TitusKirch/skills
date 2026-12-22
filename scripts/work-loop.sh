#!/bin/sh
# skill-capability: work-loop 1
# Run from the tracked repository. See the skill's REFERENCE for inputs and recovery.
#
# Usage: sh work-loop.sh <command> [arguments]
#   skill <resolving-merge-conflicts | diagnosing-bugs | grilling>
#   feedback
#   approved <github | gitlab> <issue> <approved | changesRequested | rerun | review>
#   select
#   scratch-preview
#   select review <github | gitlab>
#   partition
#   stack-check <start | bind | landing>
#   landing <preview | submit | reconcile | proof>
#   admit
#   task help
#   worker
#   worker-result [--drain <run> | --solo <run> | --observe <run>] <hc address> <station> <issue> <lock ref> [<observation JSON>]
#   usage-start <run> <implement|review> <issue>
#   usage-end <run> <complete|partial> <event id|none|-> [<codex|claude> <log or log directory>]
#   usage-records
#   usage-report [--drill-down]
#   effort help | <reserve | finish | check | status> <issue>
#   issue-range <branch> <tracker> <reference> [<since>] [<store dir>]
#   keep-work <branch> <path-safe ref> <tracker> <reference> [<store dir>]
#   keep-pending <path-safe ref> <run>
#   restore-pending <path-safe ref>
#   worktree-remove <implement | review> <path-safe ref> <run> <head> <remote ref>
#   rounds <github | gitlab> <issue>
#   notes <issue>
#   open-issues
#   limits
#   full-gate <implement | review> <run> <ref> [--branch NAME | --tree-run RUN] [--launcher] -- <runner…>
#   full-gate status
#   full-gate run -- <runner…>   Start the runner from a reserved trusted launcher.
#   tier <base rev> <head sha> [--ci]
#   ci-proof <pr> <host/owner/repo> <base branch> <head sha>
#   ready <pr> <host/owner/repo> <reviewed sha>
#   ci <pr> <host/owner/repo> [<expected workflow>…]
#   hint-route <hardening | style>
#   hint-issue <hint id> <source issue> <reviewed sha> <title>
#   hint-collect <collection> <hint id> <source issue> <reviewed sha>
#   label <github | gitlab | local> <needsTriage | refining | awaitingApproval | reviewing | hold>
#   candidates <github | gitlab>
#   grant [replace] [--proof]
#   pending-write <issue> <revision fingerprint>
#   store-branch
#   local-hold <main tree> <snapshot>
#   local-revision <main tree> <issue file> <commit as read> <hash as read>
#   append <issue file> <its hash as read> [<commit as read>]
#   unedited <main tree> <issue file> [<its hash after the append> [<before it>]]
#   unclaim <main tree> <issue file> <its hash after the append> <commit message>
#   stale-brief <main tree> <issue file>
#
# Failed reads return no verdict. Exit 2 means invalid usage.

usage() {
  sed -n '2,/^$/p' "$0" | sed 's/^#   \([^ ]\)/  work-loop.sh \1/; s/^# \{0,1\}//' >&2
  exit 2
}

# A native Windows jq ends its lines in CRLF, as in resolve-config.sh: `-b` where it takes it.
[ "$(jq -rn '"x"' 2>/dev/null)" = x ] || [ "$(jq -brn '"x"' 2>/dev/null)" != x ] || jq() { command jq -b "$@"; }

# The resolved config, `{}` where the repo has none.
config() {
  resolved=$(sh "$(dirname "$0")/resolve-config.sh" "$@") || exit $?
  [ -n "$resolved" ] || resolved='{}'
}

# A label that is switched off prints nothing, an absent one its default.
label() {
  printf '%s' "$resolved" | jq -r --arg k "$1" --arg d "${2-}" '
    (if (.work | type) == "object" then .work.labels[$k] else null end)
    | if . == false then "" else . // $d end'
}

local_hold_label() ( config --repo "$1"; label hold; )

# Report the byte span of the opening labels field, its hold count, and the other labels in order.
local_labels() {
  LC_ALL=C WORK_LOOP_HOLD="$hold" awk '
    function ws() { sub(/^[ \t]+/, "", value) }
    function take(    quote, label, c) {
      ws()
      quote = substr(value, 1, 1)
      if (quote == sq || quote == "\"") {
        while (length(value) > 1) {
          value = substr(value, 2)
          c = substr(value, 1, 1)
          if (c == quote) {
            if (quote != sq || substr(value, 2, 1) != sq) {
              value = substr(value, 2)
              return label
            }
            value = substr(value, 2)
          } else if (quote == "\"" && c == "\\") {
            value = substr(value, 2)
            c = substr(value, 1, 1)
            if (c != "\"" && c != "\\" && c != "/") exit 1
          }
          label = label c
        }
        exit 1
      }
      if (!match(value, /^[^,\]]+/)) exit 1
      label = substr(value, 1, RLENGTH)
      value = substr(value, RLENGTH + 1)
      sub(/[ \t]+$/, "", label)
      if (label !~ /^[[:alpha:]_][^][{}#]*$/ || label ~ /:[ \t]|:$/ ||
          tolower(label) ~ /^(null|true|false|on|off|yes|no|y|n)$/) exit 1
      return label
    }
    BEGIN { sq = sprintf("%c", 39); hold = ENVIRON["WORK_LOOP_HOLD"] }
    NR == 1 { if ($0 !~ /^---\r?$/) exit 1; span = length($0) + 1; next }
    /^---\r?$/ { closed = 1; exit }
    {
      start = span
      span += length($0) + 1
      raw = $0
      sub(/\r$/, "")
      if ($0 ~ /^[ \t]+[^ \t#]/ && previous) exit 1
      previous = 0
      if ($0 !~ /^labels[ \t]*:/ && $0 !~ ("^(" sq "labels" sq "|\"labels\")[ \t]*:")) next
      if (++fields != 1) exit 1
      previous = 1
      offset = start
      size = span - start
      value = substr($0, index($0, ":") + 1)
      ws()
      if (substr(value, 1, 1) != "[") exit 1
      value = substr(value, 2)
      ws()
      while (substr(value, 1, 1) != "]") {
        item = take()
        if (item ~ /[[:cntrl:]]/) exit 1
        if ("s" item == "s" hold) count++
        else labels[++n] = item
        ws()
        if (substr(value, 1, 1) == "]") break
        if (substr(value, 1, 1) != ",") exit 1
        value = substr(value, 2)
        ws()
      }
      value = substr(value, 2)
      if (value !~ /^([ \t]+#.*|[ \t]*)$/) exit 1
      if (index(value, "#")) size -= length(value) + 1 + (length(raw) - length($0))
    }
    END {
      if (!closed || count > 1) exit 1
      printf "%d %d %d\n", offset, size, count
      for (i = 1; i <= n; i++) print labels[i]
    }' "$1"
}

inspect_hold() {
  labels=$(local_labels "$1") || return 1
  case ${labels%%"$newline"*} in *' 1') return 3 ;; esac
}

newline='
'

# Read each committed version as bytes, retaining file mode, text outside labels and label order.
hold_edit() (
  for side in before after; do
    if [ "$side" = before ]; then rev=$1; else rev=$2; fi
    entry=$(git -C "$main" ls-tree "$rev" -- ":(top,literal)$rel" 2> /dev/null) || exit 1
    case $entry in '100644 blob '*|'100755 blob '*) ;; *) exit 1 ;; esac
    git -C "$main" cat-file blob "$rev:$rel" > "$tmp/hold-file" &&
      local_labels "$tmp/hold-file" > "$tmp/hold-labels" || exit 1
    IFS=' ' read -r offset size count < "$tmp/hold-labels" || exit 1
    printf '%s\n' "${entry%% *}" > "$tmp/$side.mode" &&
      printf '%s\n' "$count" > "$tmp/$side.hold" &&
      tail -n +2 "$tmp/hold-labels" > "$tmp/$side.labels" &&
      { head -c "$offset" "$tmp/hold-file" &&
        tail -c "+$((offset + size + 1))" "$tmp/hold-file"; } > "$tmp/$side.text" || exit 1
  done
  [ "$(cat "$tmp/before.hold")" != "$(cat "$tmp/after.hold")" ] &&
    cmp -s "$tmp/before.mode" "$tmp/after.mode" &&
    cmp -s "$tmp/before.labels" "$tmp/after.labels" &&
    cmp -s "$tmp/before.text" "$tmp/after.text"
)

hold_history() (
  git -C "$main" merge-base --is-ancestor "$1" "$2" || exit 1
  changes=$(git -C "$main" rev-list --full-history "$1..$2" -- ":(top,literal)$rel") || exit 1
  for change in $changes; do
    parents=$(git -C "$main" rev-list --parents -n 1 "$change") || exit 1
    set -- $parents
    shift
    case $# in
      0) exit 1 ;;
      1) hold_edit "$1" "$change" || exit 1 ;;
      *) for parent do
           git -C "$main" diff --quiet --no-ext-diff --no-textconv "$parent" "$change" -- ":(top,literal)$rel" ||
             hold_edit "$parent" "$change" || exit 1
         done ;;
    esac
  done
)

checkout_hash() (
  git -C "$main" cat-file --filters "$1:$rel" > "$tmp/checkout" &&
    git -C "$main" hash-object --no-filters "$tmp/checkout"
)

local_revision() (
  git -C "$main" ls-files -z --full-name -- ":(literal)$f" > "$tmp/rel" &&
    rel=$(tr -d '\0' < "$tmp/rel") && [ -n "$rel" ] || exit 1
  tip=$(git -C "$main" rev-parse --verify HEAD) &&
    prior=$(git -C "$main" rev-parse --verify --end-of-options "$1^{commit}") &&
    [ "$(checkout_hash "$prior")" = "$2" ] &&
    current=$(checkout_hash "$tip") &&
    hold=$(local_hold_label "$main") || exit 1
  if [ -n "$hold" ]; then
    git -C "$main" cat-file blob "$tip:$rel" > "$tmp/hold-head" &&
      local_labels "$tmp/hold-head" > /dev/null &&
      hold_history "$prior" "$tip" || exit 1
  else
    [ "$current" = "$2" ] || exit 1
  fi
  printf '%s\n' "$current"
)

# The label of a key a tracker may not have set up yet, $1 the tracker and $2 the key. A configured
# one is taken as it is. The default counts only where the tracker has that label: `gh` refuses a
# whole call over an unknown one, and a query for it finds nothing. A list that cannot be read
# fails, it is not a missing label. Off prints nothing.
optional_label() {
  case $2 in
  needsTriage) default='needs triage' ;;
  refining) default='ai: refining' ;;
  awaitingApproval) default='ai: awaiting approval' ;;
  reviewing) default='ai: reviewing' ;;
  hold)
    case $1 in github) default='ai: hold' ;; local) default= ;; *) return 0 ;; esac ;;
  *) return 2 ;;
  esac
  absent=$(printf '%s' "$resolved" | jq -r --arg k "$2" '
    (if (.work | type) == "object" then .work.labels[$k] else null end) == null') || return 1
  [ "$absent" = true ] || { label "$2"; return; }
  case $1 in github|gitlab)
    [ "${forge-}" = "$1" ] || tracker_context "$1" || return 1 ;;
  esac
  case $1 in
  local) return ;;
  github) names=$(gh api "repos/$repo/labels?per_page=100" --hostname "$host" --paginate --jq '.[] | {name}') ;;
  gitlab) names=$(gitlab_rows "$api/labels?per_page=100" "$host") && names=$(printf '%s' "$names" | jq -c '.[] | {name}') ;;
  *) return 2 ;;
  esac || { echo "work-loop: the tracker's labels could not be read" >&2; return 1; }
  found=$(printf '%s\n' "$names" | jq -s --arg d "$default" --arg tracker "$1" '
    any(.[].name; . == $d or ($tracker == "github" and ascii_downcase == $d))') || return 1
  if [ "$found" = true ]; then
    printf '%s\n' "$default"
  else
    echo "work-loop: the tracker has no label \"$default\", the default of work.labels.$2, so it is off for this run" >&2
  fi
}

# Tracker commands bind origin. Request commands can use the remote matching their bound project.
forge_context() {
  forge_resolver=$(dirname "$0")/resolve-config.sh
  capability=$1
  request_target=${2-}
  forge_remote=${3-origin}
  target_arg=${requested_target:-$request_target}
  target_proof=$(forge_resolve) || return 1
  forge=$(printf '%s\n' "$target_proof" | jq -er .provider) &&
    host=$(printf '%s\n' "$target_proof" | jq -er .host) &&
    repo=$(printf '%s\n' "$target_proof" | jq -er .repository) &&
    pr_repo=$(printf '%s\n' "$target_proof" | jq -er .qualified) &&
    web_url=$(printf '%s\n' "$target_proof" | jq -er .webUrl) &&
    api=projects/$(printf '%s\n' "$target_proof" | jq -er .project) || return 1
  if [ -n "$request_target" ] && [ "$pr_repo" != "$request_target" ]; then
    echo "work-loop: the verified target and request destination differ" >&2
    return 1
  fi
}

forge_resolve() {
  sh "$forge_resolver" --forge ${forge_remote:+--remote "$forge_remote"} ${capability:+--provider "$capability"} \
    ${target_arg:+--target "$target_arg"} "$@"
}

tracker_context() {
  configured_tracker=$(printf '%s\n' "$resolved" | jq -r '
    (.work | objects | .tracker) // (.issue | objects | .tracker) // empty') || return 1
  if [ -n "$configured_tracker" ] && [ "$configured_tracker" != "$1" ]; then
    echo "work-loop: the requested tracker differs from the configured tracker" >&2
    return 1
  fi
  forge_context "$1"
}

forge_write() {
  # A bound request argument is evidence, not an operator's explicit choice to bypass migration.
  implicit=--implicit-write
  [ -z "$requested_target" ] || implicit=
  forge_resolve --expect "$target_proof" $implicit >/dev/null || return 1
  printf '%s\n' "$target_proof" | jq -r --arg resource "$1" '
    "Destination: \(.provider) \(.qualified) (\(.remote)\(if .fork then ", fork" else "" end)) \($resource)"' >&2
}

origin_heads() {
  forge_resolve --expect "$target_proof" --implicit-write >/dev/null &&
    GIT_TERMINAL_PROMPT=0 git ls-remote --refs --heads origin 2>/dev/null &&
    forge_resolve --expect "$target_proof" --implicit-write >/dev/null
}

on_published_branch() {
  for oid in $(printf '%s\n' "$heads" | cut -f1); do
    git --no-replace-objects merge-base --is-ancestor "$1" "$oid" 2>/dev/null && return 0
  done
  return 1
}

# gitlab-rows:begin
# Every row of a GitLab list as one array. $1 is the endpoint with its per_page, $2 the host where
# glab is not to pick it. Page by page up to the empty list behind the last one: `--paginate`
# exits 0 over a page that came back blank, and the rest then passes for the whole list.
gitlab_rows() {
  [ -n "${2-}" ] || return 1
  all= page=0
  while page=$((page + 1)); do
    rows=$(glab api "$1&page=$page" --hostname "$2") &&
      rows=$(printf '%s' "$rows" | jq -sc 'if length != 1 or (.[0] | type) != "array" then error("no list") else .[0][] end') || return 1
    [ -n "$rows" ] || break
    all="$all$rows
"
  done
  printf '%s' "$all" | jq -sc .
}
# gitlab-rows:end

# GitHub's search stops at 1,000 matches. The repository's issue connection pages past them.
github_issue_pages() {
  if [ -n "${1-}" ]; then set -- -f "labels[]=$1"; else set --; fi
  pages=$(gh api graphql --hostname "$host" --paginate -F o="${repo%%/*}" -F r="${repo#*/}" "$@" -f query='
    query($o: String!, $r: String!, $labels: [String!], $endCursor: String) {
      repository(owner: $o, name: $r) {
        hasIssuesEnabled
        issues(states: [OPEN], labels: $labels, first: 100, after: $endCursor) {
          nodes { number title createdAt labels(first: 100) { totalCount nodes { name } } }
          pageInfo { hasNextPage endCursor }
        }
      }
    }') || return 1
  printf '%s\n' "$pages" | jq -sc '
    if length == 0 then error("no issue pages")
    elif .[-1].data.repository.issues.pageInfo.hasNextPage then error("issue list truncated: more pages reported")
    else .[] end
    | .data.repository
    | if .hasIssuesEnabled != true then error("repository issues are unavailable") else .issues.nodes end
    | map(with_entries(select(.key | IN("number", "title", "createdAt", "labels"))) | .labels |= (
        if .totalCount != null and .totalCount != (.nodes | length)
        then error("issue labels truncated: \(.nodes | length) of \(.totalCount)")
        else .nodes | map({name}) end))'
}

# Issue lists on stdin, one array per page or per input label, into one queue. The tracker
# already matched the input labels. GitHub labels are objects with case-insensitive names.
# GitLab labels are strings and case-sensitive.
partition() {
  jq -sc --argjson c "$resolved" --arg tracker "$1" \
    --arg working "$working" --arg blocked "$blocked" --arg escalated "${escalated-}" \
    --arg triage "$triage" --arg refining "$refining" --arg awaiting "$awaiting" --arg theirs "$theirs" \
    --arg hold "$hold" '
    def is($l): if type == "object" then (.name | test("\\A\\Q\($l | split("\\E") | join("\\E\\\\E\\Q"))\\E\\z"; "i")) else . == $l end;
    def has($set): any(.labels[]; any(is($set[] | select(. != "")); .));
    (if ($c.work | type) == "object" then $c.work.priorityLabels else null end
      // ["urgent", "high", "medium", "low"]) as $ladder
    | if length == 0 or any(type != "array") then error("no issue list on stdin") else add end
    | unique_by(.number // .iid)
    | if $tracker == "gitlab" then
        map(with_entries(select(.key | IN("iid", "number", "title", "created_at", "createdAt", "web_url", "labels"))))
      else . end
    | map(select(has([$working, $blocked, $escalated]) | not))
    | map(select(has($theirs | split("\n")) | not))
    | sort_by([(. as $i | $ladder | map(. as $l | $i | has([$l])) | index(true) // length),
               (.createdAt // .created_at // ""), (.number // .iid)])
    | {withheld: map(select(has([$triage, $refining, $awaiting]))),
       queue: map(select(has([$triage, $refining, $awaiting, $hold]) | not))}
      + (if $tracker == "github" then
        {held: map(select((has([$triage, $refining, $awaiting]) | not) and has([$hold])))}
        else {} end)'
}

# The implement loop's labels, $1 the tracker whose catalog decides an unset hold.
inputs() {
  config
  ready=$(label approved 'ai: approved') && chreq=$(label changesRequested 'ai: changes requested') &&
    working=$(label implementing 'ai: implementing') && blocked=$(label blocked 'ai: blocked') &&
    triage=$(label needsTriage 'needs triage') && refining=$(label refining 'ai: refining') &&
    awaiting=$(label awaitingApproval 'ai: awaiting approval') || exit 1
  if [ -z "$ready$chreq" ]; then
    echo "work-loop: labels.approved and labels.changesRequested are both off, so nothing is eligible: a config problem, not an empty queue" >&2
    exit 3
  fi
  hold=$(optional_label "$1" hold) || exit 1
  # Without the approval gate every open issue is input, except one that is already another
  # loop's or a human's. One label per line.
  theirs=
  [ -n "$ready" ] || theirs=$(
    printf '%s\n' "$refining" "$awaiting" && label awaitingReview 'ai: awaiting review' &&
      label reviewing 'ai: reviewing' && label escalated 'ai: escalated' && label accepted 'ai: accepted'
  ) || exit 1
}

# The reference line of issue $n on $tracker as $line, with the store directory $dir normalized.
reference() {
  dir=${dir#./}; dir=${dir%/}
  [ -n "$n" ] || { echo "stop: no issue reference" >&2; exit 1; }
  alt=
  case $tracker in
  github | gitlab) line="Refs #$n" ;;
  linear) line="Refs $n"; alt=$n ;; # alt: the bare key earlier hand-offs carry
  local) [ -n "$dir" ] || { echo "stop: tracker local without a store directory" >&2; exit 1; }
    line="Refs $n" ;;
  *) echo "stop: no reference format for tracker '$tracker'" >&2; exit 1 ;;
  esac
}

# Whether commit $1 is that issue's: 0 yes, 1 no, 2 unreadable. It is when its footer — the
# message's last paragraph, after the subject, every line a trailer — has a line that IS the
# reference: `Refs #42`, `Refs ENG-42` or the earlier bare `ENG-42`, `Refs <path>`. The reference
# anywhere in the body is prose.
bound() {
  msg=$(git show -s --format=%B "$1") || return 2
  printf '%s\n' "$msg" | ref=$line alt=$alt awk '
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
}

# The label that puts an issue into review, $review. Exit 3 where the repo switched it off.
review_label() {
  review=$(label awaitingReview 'ai: awaiting review') || exit 1
  [ -n "$review" ] || { echo "work-loop: labels.awaitingReview is off, so the pull request is the signal" >&2; exit 3; }
}

# The merge request at the pinned project. Not read: $mr is empty.
merge_request() {
  mr=$(glab api "$api/merge_requests/$pr" --hostname "$host") || mr=
}

# What a hint's entry is found and traced by, checked, and its text from stdin.
hint_input() {
  [ -n "$id" ] && [ -n "$n" ] && printf '%s\n' "$sha" | grep -Eq '^([0-9a-f]{40}|[0-9a-f]{64})$' || usage
  text=$(cat)
  [ -n "$text" ] || usage
}

# hc supplies rendered terminal text. Only assistant turns can start a result; fenced
# examples elsewhere and the client input box cannot. Keep the last heading even if empty.
rendered_unit_result() {
  awk '
    function closes_object(line,    i, c) {
      if (quoted) sub(/^[ \t]+/, "", line)
      for (i = 1; i <= length(line); i++) {
        c = substr(line, i, 1)
        if (escaped) escaped = 0
        else if (quoted && c == "\\") escaped = 1
        else if (c == "\"") quoted = !quoted
        else if (!quoted && c == "{") depth++
        else if (!quoted && c == "}" && --depth == 0) return 1
      }
      return 0
    }
    {
      sub(/\r$/, "")
      if ($0 ~ /^[ ]*(›|❯)( |$)/) {
        if ($0 !~ /^[ ]*(›|❯)[ ]*$/) {
          prompt = 1
          if (!composer) seen = 0
        }
        assistant = 0; capture = ""; fence = ""
        next
      }
      if ($0 ~ /^[ ]*───/) { assistant = 0; capture = ""; fence = ""; composer = 1; next }
      if ($0 ~ /^(•|⏺|●)( |$)/) {
        sub(/^(•|⏺|●) ?/, "")
        if (prompt) { seen = 0; prompt = 0 }
        assistant = 1; capture = ""; fence = ""; composer = 0
      }
      if (!assistant) next
      marker = ""; info = ""
      if (match($0, /^ {0,3}(```+|~~~+)/)) {
        marker = substr($0, RSTART, RLENGTH)
        sub(/^ +/, "", marker)
        info = substr($0, RLENGTH + 1)
        gsub(/^[ \t]+|[ \t]+$/, "", info)
      }
      if (fence != "") {
        if (index(marker, fence) == 1 && info == "") {
          if (capture == "fenced") complete = 1
          fence = ""; capture = ""
        } else if (capture == "fenced") candidate = candidate $0 "\n"
        next
      }
      if (marker != "") {
        fence = marker
        capture = capture == "heading" && (info == "json" || info == "") ? "fenced" : ""
        next
      }
      if ($0 ~ /^ {0,3}(#{1,6} +)?Unit result *$/) {
        seen = 1; candidate = ""; complete = 0; capture = "heading"
        next
      }
      if (capture == "heading" && $0 ~ /^[ ]*$/) next
      if (capture == "heading" && $0 ~ /^[ ]*\{/) {
        depth = quoted = escaped = 0
        capture = "bare"
      }
      if (capture == "bare") {
        candidate = candidate $0 "\n"
        if (closes_object($0)) { complete = 1; capture = "" }
      } else capture = ""
    }
    END {
      if (!seen) exit 3
      if (!complete) exit 4
      printf "%s", candidate
    }
  '
}

report_worker() {
  jq -cn --argjson wait "$waited" --arg state "$1" --arg reason "${2-}" \
    --argjson observation "${observation:-null}" --argjson result "${result:-null}" '
      {state: $state, wait: $wait}
      + (if $reason == "" then {} else {reason: $reason} end)
      + (if $observation == null then {} else {observation: $observation} end)
      + (if $result == null then {} else {result: $result} end)'
}

unit_result_problem() {
  jq -er --arg issue "$issue" --arg station "$station" '
    def keys_present($keys):
      type == "object" and (. as $object | all($keys[]; . as $key | $object | has($key)));
    def word: type == "string" and length > 0;
    def sha: type == "string" and test("^(?:[0-9a-f]{40}|[0-9a-f]{64})$");
    def issue_ref:
      type == "string" and test("^(?:(?:github|gitlab):[^#]+#[1-9][0-9]*|linear:[^:]+|local:.+)$");
    def strings_unique: type == "array" and all(.[]; word) and (unique | length) == length;
    def decision_target:
      type == "object" and (
        .type == "issue" and (.ref | issue_ref) and (.revision | word) and
          (if has("proposal") then .proposal | sha else true end)
        or .type == "artifact" and (.path | word) and (.revision | sha)
        or .type == "terminal"
      );
    def decision:
      keys_present(["version","id","question","options","recommended","dependsOn","status","target","answer"])
      and .version == 1 and (.id | word) and (.question | word)
      and (.options | type == "array" and all(.[]; type == "object" and (.id | word) and (.text | word)))
      and ([.options[].id] | strings_unique)
      and (.recommended == null or (.recommended as $id | any(.options[]; .id == $id)))
      and (.dependsOn | strings_unique)
      and (.status == "answerable" or (.status == "pending" and (.dependsOn | length > 0)))
      and (.target | decision_target) and .answer == null;
    def outcome:
      .outcome as $outcome |
      (["preview","skipped","error"] + ({
        implement: ["awaitingReview","changesRequested","approved","blocked","escalated","gateUnavailable"],
        review: ["accepted","changesRequested","blocked","escalated","gateUnavailable"],
        refine: ["recommendReady","awaitingAnswers","awaitingWrite","notWorthWorking"]
      }[.station])) | index($outcome) != null;
    def station_fields:
      if .station == "refine" then
        .branch == null and .pr == null and .head == null and .round == null
        and (.recorded == null or (.recorded == "awaitingApproval" and
          (.outcome == "recommendReady" or .outcome == "awaitingAnswers")))
        and (if .outcome == "awaitingAnswers" then (.questions | length > 0)
             elif .outcome == "recommendReady" or .outcome == "awaitingWrite" then .questions == []
             else true end)
      else
        .recorded == null
        and (if .station == "review" and (.outcome == "accepted" or .outcome == "changesRequested")
             then .head != null
             elif .station == "implement" and (.outcome == "approved" or .outcome == "changesRequested")
             then .head == null
             else true end)
      end;
    if type != "object" then "malformed-result"
    elif .version != 2 then "unsupported-version"
    elif (keys_present(["version","station","issue","outcome","recorded","branch","pr","head","round","questions"]) | not)
      then "invalid-result"
    elif .station != $station or .issue != $issue then "conflicting-result"
    elif (outcome
      and (.branch == null or (.branch | word))
      and (.pr == null or (.pr | type == "string" and test("^https?://[^/[:space:]]+/[^[:space:]]+$")))
      and (.head == null or (.head | sha))
      and (.round == null or (.round | type == "number" and . >= 0 and floor == .))
      and (.usageEvent == null or (
        .station != "refine" and (.usageEvent | type == "string" and test("^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$"))))
      and (.questions | type == "array" and all(.[]; decision) and ([.[].id] | strings_unique))
      and (.pendingWrite == null or (
        .station == "refine" and (.outcome == "awaitingWrite" or .outcome == "awaitingAnswers" or .outcome == "error")
        and (.pendingWrite | type == "object" and (.path | type == "string" and startswith("/")) and (.hash | sha))))
      and station_fields) then ""
    else "invalid-result" end
  '
}

read_worker_screen() {
  screen=$(hc read --json --lines "$1" "$address") || return "$?"
  printf '%s\n' "$screen" | jq -sec '
    if length == 1 and (.[0].text | type) == "string" and (.[0].complete | type) == "boolean"
    then .[0] else error("invalid hc read response") end'
}

worker_drain_deadline() {
  deadline=
  tree_lock=
  [ "$station" != implement ] || tree_lock=tree
  for name in "$station" $tree_lock; do
    code=0
    owner=$(sh "$(dirname "$0")/worklock.sh" judge "$name") || code=$?
    case $code in 0 | 10 | 11) ;; *) return "$code" ;; esac
    if [ "$(printf '%s\n' "$owner" | sed -n 's/^run=//p')" != "$drain_run" ]; then
      [ "$name" != tree ] || continue
      echo "worker-result: $name drain lock is not held by $drain_run" >&2
      return 1
    fi
    refreshed=$(printf '%s\n' "$owner" | sed -n 's/^refreshed=//p')
    stale=$(printf '%s\n' "$owner" | sed -n 's/^window=//p')
    case $refreshed in '' | *[!0-9]*) return 1 ;; esac
    case $stale in '' | *[!0-9]*) return 1 ;; esac
    due=$(jq -nr --arg refreshed "$refreshed" --arg stale "$stale" '
      ($refreshed | tonumber) + ($stale | tonumber) | [., 9007199254740991] | min') || return 1
    if [ -z "$deadline" ] || [ "$due" -lt "$deadline" ]; then deadline=$due; fi
  done
}

observe_working_worker() {
  history=$(read_worker_screen 2000) || return "$?"
  if printf '%s\n' "$history" | jq -e '.how == "history"' >/dev/null; then
    terminal=$(hc get --json "$address") || return "$?"
    rows=$(printf '%s\n' "$terminal" | jq -ser --arg address "$address" '
      if length == 1 and (.[0] | .address == $address and
        (.rows | type == "number" and . > 0 and floor == .))
      then .[0].rows else error("invalid hc terminal size") end') || return 1
    # Keep committed rows still in the viewport. Only the viewport has live UI to strip.
    output=$(printf '%s\n' "$history" | jq -c --argjson rows "$rows" '
      .text | split("\n") as $lines
      | $lines[:- $rows] + ($lines[-$rows:]
        | (map(test("^ *[›❯]([ \u00a0]|$)")) | rindex(true)) as $prompt
        | .[:($prompt // length)]
        | map(select(test("^ *(?:[•◐◓◑◒] .+\\(.*esc to interrupt\\)|[*✢✳✶✻✽·] .+…(?: \\(.*\\))?) *$") | not))
        | (map(test("[^ \t\r]")) | rindex(true)) as $last
        | .[:(($last // -1) + 1)])') || return 1
    source=history
  else
    screen=$(read_worker_screen 0) || return "$?"
    output=$(printf '%s\n' "$screen" | jq -c .text) || return 1
    source=screen
  fi
  lock_status=0
  lock=$(sh "$(dirname "$0")/worklock.sh" judge "$station:$lock_ref") || lock_status=$?
  case $lock_status in 0 | 10 | 11) ;; *) return "$lock_status" ;; esac
  config
  window=$(printf '%s\n' "$resolved" | jq -er '
    (if (.work | type) == "object" then .work.lock.staleAfter else null end) // 14400
    | select(type == "number" and . > 0 and floor == .)') || return 1
  now=$(date +%s) || return "$?"
  stamp=$(printf '%s\n' "$lock" | sed -n '/^run=/p; /^refreshed=/p')
  digest=$(
    printf '%s\n' "$address" "$station" "$issue" "$lock_ref" "$stamp" "$source" "$output" |
      git hash-object --stdin
  ) || return "$?"
  observation=$(jq -cn --arg hash "$digest" --argjson now "$now" --argjson previous "$previous" \
    --argjson checkAt "${check_at:-null}" --argjson window "$window" --argjson lock "$lock_status" '
    {hash: $hash, since: (if $previous.hash == $hash and $previous.since <= $now
                        then $previous.since else $now end)}
    # An early maintenance return must leave the scheduled progress check in place.
    | if $checkAt != null and $now < $checkAt then .checkAt = $checkAt else . end
    | if $lock == 10 then . else .silentAt = ([.since + $window, 9007199254740991] | min) end') || return 1
  silent_at=$(printf '%s\n' "$observation" | jq -r '.silentAt // empty') || return 1
}

usage_store() {
  usage_dir=$(git rev-parse --path-format=absolute --git-common-dir) || exit 1
  usage_dir=$usage_dir/tituskirch-skills/usage
}

usage_key() {
  jq -en --arg run "$1" '$run | test("^[0-9]+-[0-9]+-[a-f0-9]{8}$")' >/dev/null || usage
  usage_store
  usage_file=$usage_dir/$1.json
}

usage_index() {
  if [ -e "$usage_dir" ] && { [ ! -d "$usage_dir" ] || [ ! -r "$usage_dir" ] || [ ! -x "$usage_dir" ]; }; then
    printf 'null\n'
    return
  fi
  for file in "$usage_dir"/*.json; do
    [ -e "$file" ] || [ -L "$file" ] || continue
    if [ -f "$file" ] && [ ! -L "$file" ] &&
      jq -sec --arg id "${file##*/}" '
        def time: type == "number" and isfinite and . >= 0 and floor == .;
        def name: type == "string" and test("^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$");
        def counts:
          (keys_unsorted - ["model","uncached","cacheRead","cacheWrite","output","partial"] == [])
          and (.model == null or (.model | type == "string" and test("^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")))
          and all(.uncached, .cacheRead, .cacheWrite, .output; . == null or time)
          and (.partial == null or (.partial | type == "object"
            and (keys_unsorted - ["uncached","cacheRead","cacheWrite","output"] == [])
            and all(.[]; time)));
        if length == 1 and (.[0] | .version == 1 and (.id + ".json" == $id)
          and (.id | test("^[0-9]+-[0-9]+-[a-f0-9]{8}$"))
          and (.stage == "implement" or .stage == "review")
          and (.issue | type == "string" and test("^(?:(?:github|gitlab):[^#]+#[1-9][0-9]*|linear:[^:]+|local:.+)$"))
          and (.started | time) and (.ended == null or (.ended | time))
          and (.complete | type == "boolean")
          and (.event == null or .event == false or (.event | name))
          and (.usage | type == "array" and all(.[]; counts)
            and (map(.model) | length == (unique | length)))
        ) then .[0] | {version, id, issue, stage, started, ended, event, complete, usage}
        else null end' "$file" 2>/dev/null
    then
      :
    else
      printf 'null\n'
    fi
  done
}

native_usage() {
  jq -sc --arg client "$1" --arg run "$2" '
    def count: if type == "number" and isfinite and . >= 0 and floor == . then . else null end;
    # Provider-qualified names can carry tenant identifiers, including fine-tune IDs.
    def model: if type == "string" and test("^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")
               then . else null end;
    def text:
      if type == "string" then .
      elif type == "array" then [ .[] | .text? | strings ] | join("\n")
      else "" end;
    def codex_child:
      any(.[]; .type == "session_meta" and (.payload.source |
        . == "subagent" or (objects | has("subagent"))));
    def prompt:
      if $client == "codex" then
        first(.[] | select(.type == "event_msg" and .payload.type == "user_message") | .payload.message | text)
        // first(.[] | select(.type == "response_item" and .payload.role == "user") | .payload.content | text
                 | select(startswith("# AGENTS.md instructions for ") or startswith("<environment_context>") | not))
      else
        first(.[] | select(.type == "user" and .isMeta != true) | .message.content | text)
      end // "";
    # A reset or an absent final field cannot establish that field across the stream.
    def cumulative:
      map(count) as $values | map(count | numbers) as $known
      | if $known == ($known | sort) then $values[-1] else null end;
    def codex:
      ([.[] | select(.type == "turn_context") | .payload.model | model] | unique) as $models
      | [.[] | select(.type == "event_msg" and .payload.type == "token_count")
             | .payload.info.total_token_usage | objects] as $totals
      | {model: (if ($models | length) == 1 then $models[0] else null end),
         input: ($totals | map(.input_tokens) | cumulative),
         cacheRead: ($totals | map(.cached_input_tokens) | cumulative),
         cacheWrite: ($totals | map(.cache_write_input_tokens) | cumulative),
         output: ($totals | map(.output_tokens) | cumulative)}
      | .uncached = (if .input != null and .cacheRead != null and .cacheWrite != null
                     and .input >= .cacheRead + .cacheWrite
                     then .input - .cacheRead - .cacheWrite else null end)
      | del(.input) | [.];
    def fields: ["uncached","cacheRead","cacheWrite","output"];
    def combine:
      . as $messages | reduce fields[] as $field ({model: .[0].model};
        ($messages | map(.[$field])) as $samples
        | if any($samples[]; . == null)
          then .[$field] = null
            | ($samples | map(numbers) | add) as $partial
            | if $partial != null then .partial[$field] = $partial else . end
          else .[$field] = ($samples | add)
          end);
    def claude:
      [.[] | select(.type == "assistant" and .message.model != "<synthetic>")
           | .message | select(.usage | type == "object")] as $messages
      | if any($messages[]; (.id | type != "string" or length == 0)) then []
        else $messages | group_by(.id)
        | map({
            model: (map(.model | model) | unique | if length == 1 then first else null end),
            uncached: (map(.usage.input_tokens) | cumulative),
            cacheRead: (map(.usage.cache_read_input_tokens) | cumulative),
            cacheWrite: (map(.usage.cache_creation_input_tokens) | cumulative),
            output: (map(.usage.output_tokens) | cumulative)
          })
        | group_by(.model) | map(combine)
        end;
    if ($client == "codex" and codex_child) or (prompt | split("\n") | index("Worker run id: " + $run)) == null
    then error("unbound usage")
    elif $client == "codex" then codex else claude end
    | map(select(any(.model, .uncached, .cacheRead, .cacheWrite, .output, .partial; . != null)))
  ' "$3" 2>/dev/null
}

find_native_usage() (
  if [ -f "$3" ]; then
    native_usage "$@"
    return
  fi
  [ -d "$3" ] || return 1
  started=$(jq -er '.started | numbers | select(isfinite and . >= 0 and floor == .)
    | . - 1 | strftime("%Y%m%d%H%M.%S")' "$usage_file") || return 1
  cutoff=$(mktemp) || return 1
  trap 'rm -f -- "$cutoff"' EXIT
  TZ=UTC0 touch -t "$started" "$cutoff" || return 1
  candidates=$(find "$3" -type f -name '*.jsonl' -newer "$cutoff" 2>/dev/null) || return 1
  {
    while IFS= read -r candidate; do
      [ -n "$candidate" ] || continue
      native_usage "$1" "$2" "$candidate" || :
    done << CANDIDATES
$candidates
CANDIDATES
  } | jq -sec 'unique | if length == 1 then first else empty end'
)

verb=${1-}
requested_target=
[ "$verb" != --forge-target ] || {
  [ -n "${2-}" ] && [ -n "${3-}" ] || usage
  requested_target=$2
  shift 2
  verb=$1
}
[ $# -eq 0 ] || shift
case $verb in
effort)
  if [ "$#" -eq 1 ] && [ "$1" = help ]; then
    cat <<'EFFORT_HELP'
effort reserve|check|finish|status ISSUE (qualified; JSON except status).
reserve: {actions:[{id,station,kind,worker}]}; check: {id,station,worker};
finish: {id,state,proof}. See Task effort for constraints, retries and proof.
Launch only on reserved. The launcher settles queued starts.
EFFORT_HELP
    exit 0
  fi
  [ "$#" -eq 2 ] || usage
  case $1 in reserve | finish | check | status) ;; *) usage ;; esac
  jq -en --arg issue "$2" '$issue | test("^(?:(?:github|gitlab):[^#]+#[1-9][0-9]*|linear:[^:]+|local:.+)$")' >/dev/null || usage
  issue=$2
  case $issue in github:* | gitlab:*) issue=$(printf '%s' "$issue" | LC_ALL=C tr 'A-Z' 'a-z') ;; esac
  if [ "$1" = status ]; then
    request='{}'
  else
    request=$(jq -sec 'if length == 1 and (.[0] | type) == "object" then .[0] else error("invalid effort request") end') || exit 1
  fi
  key=$(printf '%s\n' "$issue" | git hash-object --stdin) || exit 1
  ref=refs/tituskirch-skills/effort/$key
  previous=$(git rev-parse --verify --quiet "$ref") || previous=
  if [ -n "$previous" ]; then
    record=$(git cat-file blob "$previous") || exit 1
  else
    record=null
  fi
  if [ "$1" = status ] && [ "$record" = null ]; then
    printf '%s\n' '{"decision":"unrecorded"}'
    exit 0
  fi
  parent_live=false
  if [ "$1" = reserve ]; then
    parent_owner=$(printf '%s\n' "$record" | jq -r --argjson request "$request" '
      .entries[]? | select(.id == $request.parent and (.station | IN("implement", "review", "refine")))
      | [.station, .id] | join(":")') || exit 1
    if [ -n "$parent_owner" ]; then
      case $issue in
      github:* | gitlab:*) lock_ref=${issue##*#} ;;
      *) lock_ref=${issue#*:} ;;
      esac
      owner=$(sh "$(dirname "$0")/worklock.sh" judge "${parent_owner%%:*}:$lock_ref")
      if [ "$?" -eq 10 ] &&
        printf '%s\n' "$owner" | grep -Fxq "run=${parent_owner#*:}" &&
        printf '%s\n' "$owner" | grep -Fxq "host=$(uname -n)"; then
        parent_live=true
      fi
    fi
  fi
  result=$(printf '%s\n' "$record" | jq -sec --arg issue "$issue" --arg operation "$1" \
    --argjson request "$request" --argjson parent_live "$parent_live" '
    def word: type == "string" and length > 0;
    def words: type == "array" and all(.[]; word);
    def number: type == "number" and isfinite and . >= 0 and . <= 9007199254740991;
    def count: number and . == floor;
    def units: ["starts", "attempts"];
    def prior: type == "object" and (keys - units | length == 0) and all(.[]; count);
    def ceilings: type == "object" and all(to_entries[]; (.key | word) and (.value | number)
      and (if (.key == "starts" or .key == "attempts") then (.value | count) else true end));
    def id: type == "string" and test("^[0-9]+-[0-9]+-[a-f0-9]{8}$");
    def station: IN("implement", "review", "refine");
    def kind: IN("start", "attempt");
    def action: (.id | id) and (.station | station) and (.kind | kind)
      and (.worker == null or (.worker | word)) and (.question == null or (.question | word))
      and (.extra == null or (.extra | type == "boolean"));
    def actions: type == "array" and all(.[]; action)
      and (map(.id) | length == (unique | length));
    def outcome: IN("complete", "failed", "indeterminate", "noStart");
    def stop($reason): {decision: "stop", reason: $reason, record: .};
    def entry($id): first(.entries[] | select(.id == $id));
    def model_allowed($models): . as $worker | $models == null or ($models | index($worker) != null);
    def used($unit):
      if $unit == "rounds" then .rounds.used
      elif .prior[$unit] == null then null
      else .prior[$unit] + ([.entries[] | select(.state != "noStart" and ($unit == "attempts" or .kind == "start"))] | length) end;
    def remaining:
      . as $record | .limits | with_entries(.key as $unit | ($record | used($unit)) as $used
        | .value = (if $used == null then null else .value - $used end));
    def round_evidence:
      if ($request.rounds | (.used | count) and (.next | count) and (.evidence | word))
      then .rounds = $request.rounds else error("invalid review round evidence") end;
    def constraints:
      ($request.baseline // {counts: {}}) as $baseline
      | ($request.renewal // {}) as $renewal
      | ($request.limits // {}) as $limits
      | if ($baseline.counts | prior | not) or ($request.baseline != null and ($baseline.evidence | word | not))
        or ($limits | ceilings | not) or ($request.models != null and ($request.models | words | not))
        or ($request.retry != null and ($request.retry | type != "array" or any(.[]; id | not)))
        or ($request.renewal != null and (($renewal.id | word | not) or (($renewal.limits // {}) | ceilings | not)
          or ($renewal.models != null and ($renewal.models | words | not))))
      then error("invalid effort constraints or evidence") else . end
      | reduce ($baseline.counts | to_entries[]) as $fact (.;
          if .prior[$fact.key] != null and .prior[$fact.key] != $fact.value then error("prior effort evidence changed")
          elif .prior[$fact.key] == null then .prior[$fact.key] = $fact.value | .evidence[$fact.key] = $baseline.evidence
          else . end)
      | if $renewal.id != null and (.renewals | index($renewal.id) == null) then
          .renewals += [$renewal.id] | .limits += ($renewal.limits // {})
          | if $renewal | has("models") then .models = $renewal.models else . end
        else . end
      | reduce ($limits | to_entries[]) as $limit (.;
          .limits[$limit.key] = ([.limits[$limit.key], $limit.value] | map(numbers) | min))
      | if $request.models == null then .
        elif .models == null then .models = $request.models
        else .models |= map(select(model_allowed($request.models))) end
      | if $request.rounds == null then .rounds = null else round_evidence end;
    if length != 1 then error("invalid effort history") else .[0] end
    | if . == null then {version: 1, issue: $issue, openedAt: (now | floor), entries: [],
        prior: {}, evidence: {}, limits: {}, models: null, renewals: [], retried: []}
      elif .version == 1 and .issue == $issue and (.entries | actions
        and all(.[]; .state == "reserved" or (.state | outcome))) and (.prior | prior)
        and (.limits | ceilings) and (.models == null or (.models | words)) and (.renewals | words)
        and (.retried | type == "array" and all(.[]; id)) then .
      else error("invalid effort history") end
    | if $operation == "status" then {decision: "recorded", record: .}
      elif $operation == "reserve" then
        if ($request.actions | actions and length > 0 | not) then error("invalid planned actions") else . end
        | constraints
        | .models as $models | remaining as $remaining
        | ($request.parent // null) as $parent
        | ($request.coordinator // null) as $coordinator
        | (entry($parent) // null) as $active
        | if $coordinator != null and ($parent != null or all($request.actions[]; .id != $coordinator))
          then error("coordinator must be a planned action") else . end
        | if $coordinator != null and any($request.actions[]; .station != "refine")
          then error("only refinement phases may use a coordinator reservation") else . end
        | ($request.actions | map(select(.kind == "start")) | length) as $starts
        | [$request.actions[].id] as $ids
        | (first($remaining | to_entries[] | select(.value == null) | .key) // null) as $unknown
        | .rounds.next as $next
        | (first($remaining | to_entries[] | select(.value < (if .key == "starts" then $starts
            elif .key == "rounds" then $next else ($ids | length) end)) | .key) // null) as $short
        | (first(.entries[] | select(.id != $parent and (.state == "reserved" or .state == "indeterminate"))) // null) as $pending
        | . as $record
        | if any(($request.retry // [])[]; . as $id | ([$record.entries[] | select(.id == $id and .state == "failed")] | length) != 1)
          then error("retry must name an observed failed action") else . end
        | (.retried + ($request.retry // []) | unique) as $retried
        | ([.entries[] | select(.state == "failed" and (.id as $id | $retried | index($id) == null))]
            | map(.station) | unique) as $failed
        | if $parent != null and ($parent_live == false or $active.state != "reserved" or $active.parent != null)
          then stop("parent must be the outstanding action of the live issue lock owner")
          elif $parent != null and (($request.actions | length == 1 and
            all(.[]; .kind == "attempt" and .station == $active.station and .worker == $active.worker))
            or ($active.station == "refine" and all($request.actions[]; .station == "refine" and .kind == "start")) | not)
          then stop("parent permits only its own retry or refinement phase starts")
          elif any(.entries[]; .id as $id | $ids | index($id) != null) then stop("action already recorded")
          elif any($request.actions[]; .station == "review" and .extra == true) or
            ([$request.actions[] | select(.station == "review")] | length) > 1
          then stop("review uses one independent reviewer")
          elif any($request.actions[]; .extra == true and .question == null)
          then stop("additional work needs a named risk or disputed question")
          elif any($request.actions[]; .worker | model_allowed($models) | not)
          then stop("planned worker does not meet the authorized client, model and effort")
          elif $unknown then stop("prior consumption or action cost in \($unknown) is unknown")
          elif $short then stop("issue allowance in \($short) is exhausted for the planned work")
          elif $pending then stop("reconcile outstanding or indeterminate action \($pending.id)")
          elif any($request.actions[]; .station as $station | $failed | index($station) != null)
          then stop("earlier failed action needs authorized retry")
          else .retried = $retried
          | .entries += ($request.actions | map({id, station, kind, worker}
            + (with_entries(select(.key == "extra" or .key == "question"))) + {state: "reserved"}
            + if $parent != null then {parent: $parent}
              elif $coordinator != null and .id != $coordinator then {parent: $coordinator}
              else {} end))
          | {decision: "reserved", record: .} end
      elif ($request.id | id | not) then error("invalid effort action id")
      else (entry($request.id) // null) as $entry
        | if $entry == null then stop("no reservation for this action")
          elif $operation == "check" then
            (if $request.rounds == null then . else round_evidence end)
            | .models as $models | .rounds.next as $next | remaining as $remaining
            | if $entry.state != "reserved" or $entry.station != $request.station or $entry.worker != $request.worker
              or ($request.worker | model_allowed($models) | not) then stop("reservation does not match this worker")
              elif any($remaining | to_entries[]; .value == null or .value < (if .key == "rounds" then $next else 0 end))
              then stop("remaining authorization does not cover this action")
              else {decision: "reserved", entry: $entry, record: .} end
          elif ($request.state | outcome | not) or ($request.proof | word | not) then error("invalid effort outcome or proof")
          elif $request.state == "complete" and any(.entries[]; .parent == $entry.id and (.state == "reserved" or .state == "indeterminate"))
          then stop("dependent actions still need reconciliation")
          elif $entry.state == "reserved" or $entry.state == "indeterminate" then
            .entries |= map(if .id == $request.id then . + {state: $request.state, proof: $request.proof} else . end)
            | {decision: "recorded", record: .}
          else stop("action already settled") end
      end
    | if .record then .record as $record | . + ($record | {issue, openedAt, entries, prior, evidence, models, limits, rounds,
        remaining: remaining, unknown: ([units[], (.limits | keys[])] | unique
          | map(select(. as $unit | ($record | used($unit)) == null)))}) else . end') || exit 1
  updated=$(printf '%s\n' "$result" | jq -c --arg operation "$1" \
    'select($operation == "reserve" or ($operation == "finish" and .decision == "recorded")) | .record // empty') || exit 1
  if [ -n "$updated" ]; then
    # The ref compare-and-swap is shared by all stations and linked worktrees.
    object=$(printf '%s\n' "$updated" | git hash-object -w --stdin) || exit 1
    if ! git update-ref "$ref" "$object" "$previous"; then
      echo 'work-loop: effort history changed or could not be saved; stop before acting' >&2
      exit 1
    fi
  fi
  printf '%s\n' "$result" | jq -c 'del(.record)'
  ;;

usage-start)
  [ "$#" -eq 3 ] || usage
  case $2 in implement | review) ;; *) usage ;; esac
  usage_key "$1"
  umask 077
  mkdir -p "$usage_dir" || exit 1
  draft=$(mktemp "$usage_dir/.start.XXXXXX") || exit 1
  trap 'rm -f -- "$draft"' EXIT
  jq -cn --arg id "$1" --arg stage "$2" --arg issue "$3" \
    '$issue | if test("^(?:(?:github|gitlab):[^#]+#[1-9][0-9]*|linear:[^:]+|local:.+)$")
      then {version: 1, id: $id, issue: $issue, stage: $stage, started: (now | floor),
            ended: null, event: null, complete: false, usage: []}
      else error("invalid issue reference") end' > "$draft" &&
    ln -- "$draft" "$usage_file" ;;

usage-end)
  [ "$#" -eq 3 ] || [ "$#" -eq 5 ] || usage
  case $2 in complete | partial) ;; *) usage ;; esac
  usage_key "$1"
  [ -f "$usage_file" ] && [ ! -L "$usage_file" ] || exit 1
  counters=null
  complete=false
  [ "$2" != complete ] || complete=true
  if [ "$#" -eq 5 ]; then
    case $4 in claude | codex) ;; *) usage ;; esac
    if ! counters=$(find_native_usage "$4" "$1" "$5"); then
      echo 'work-loop: no readable usage bound to this worker' >&2
      counters=null
    fi
  fi
  umask 077
  draft=$(mktemp "$usage_dir/.end.XXXXXX") || exit 1
  trap 'rm -f -- "$draft"' EXIT
  jq -ce --arg id "$1" --arg event "$3" --argjson complete "$complete" --argjson usage "$counters" '
    select(.version == 1 and .id == $id and .ended == null)
    | (if $event == "-" then .event
      elif $event == "none" then false
      elif $event | test("^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$") then $event
      else error("invalid usage event id") end) as $bound
    | . + {event: $bound, complete: ($complete and $usage != null), usage: ($usage // .usage),
      ended: (if $complete then now | floor else null end)}
  ' "$usage_file" > "$draft" &&
    mv -f -- "$draft" "$usage_file" ;;

usage-records)
  [ "$#" -eq 0 ] || usage
  usage_store
  usage_index | jq -sc '{records: map(objects), unreadable: map(nulls) | length}' ;;

usage-report)
  case $#:${1-} in
    0:) drill=false ;;
    1:--drill-down) drill=true ;;
    *) usage ;;
  esac
  usage_store
  {
    jq -sec 'if length == 1 then .[0] else error("invalid usage report evidence") end' || exit 1
    usage_index
  } | jq -sec --argjson drill "$drill" '
    def time: type == "number" and isfinite and . >= 0;
    def issue: type == "string" and length > 0;
    def tracker:
      .start as $start | .end as $end
      | ($start | time) and ($end | time) and $start < $end
      and (.populationComplete | type == "boolean")
      and (.issues | type == "array" and all(.[];
        (.issue | issue) and (.history | type == "boolean")
        and (.acceptedAt == null or (.acceptedAt | time))
        and (.readyAt == null or (.readyAt | time))
        and (.returned == null or (.returned | type == "boolean")))
        and (map(.issue) | length == (unique | length)))
      and (.events | type == "array" and all(.[];
        (.issue | issue) and (.id | issue) and (.at | time)
        and (.beforeAcceptance == null or (.beforeAcceptance | type == "boolean"))
        and (.stage == "implement" or .stage == "review")));
    def counters: ["uncached", "cacheRead", "cacheWrite", "output"];
    def known($field):
      .complete and (.usage | length > 0 and all(.[]; .[$field] != null));
    def count_values($field):
      [.[].usage[] | .[$field] // .partial[$field] | numbers];
    def histogram($bounds):
      map(. as $value | [$bounds[] | select(. <= $value)] | length)
      | group_by(.) | map(.[0] as $i |
          {from: (if $i == 0 then 0 else $bounds[$i - 1] end), to: $bounds[$i], issues: length});
    def stats($bounds):
      sort as $values | length as $n | ($n / 2 | floor) as $middle
      | {distribution: histogram($bounds)}
      + if $n == 0 then {} else {
          median: (if $n % 2 == 1 then $values[$middle]
                   else ($values[$middle - 1] + $values[$middle]) / 2 end)
        } end;
    def by_model:
      [.[] as $r | $r.usage[] | . + {stage: $r.stage}]
      | group_by([.stage, .model])
      | map(. as $parts | {
          stage: .[0].stage, model: .[0].model,
          counters: (reduce counters[] as $field ({};
            [$parts[] | .[$field] // .partial[$field] | numbers] as $available
            | . + {($field): {recordedStarts: ($available | length), total: ($available | add)}}))
        });
    def compatible($event):
      .event != false and .started <= $event.at and (.ended == null or .ended >= $event.at);
    def observed:
      [ .[] | select(.record) | .record ] as $records
      | [ .[] | select(.event) | .event ] as $events
      | [ $events[] | . as $e | select([$records[] | select(.event == $e.id)] | length == 1) ] as $matched
      | [ $events[] | . as $e | select(all($matched[]; .id != $e.id)) ] as $unmatched
      | [ $records[] | . as $r | select(all($matched[]; .id != $r.event)) ] as $unpaired
      | [ $unmatched[] | . as $e | select(any($unpaired[]; compatible($e))) ] as $ambiguous
      | [ $unpaired[] | . as $r | select(any($ambiguous[]; . as $e | $r | compatible($e))) ] as $possible
      | {records: $records,
         observed: (($records | length) + ($unmatched | length)
           - ([($ambiguous | length), ($possible | length)] | min)),
         lowerBound: ($ambiguous | length > 0)};
    def per_issue($rows):
      . as $issue | [$rows[] | select(.issue == $issue.issue)] as $issue_rows
      | [$issue_rows[] | select(.category == "accepted")] | group_by(.stage) | map(observed)
      | {issue: $issue.issue, returned: $issue.returned,
         records: [.[].records[]], observed: (map(.observed) | add // 0),
         lowerBound: (($issue.history | not) or any(.[]; .lowerBound)
           or any($issue_rows[]; .category == "unknownAcceptance" and .at == $issue.acceptedAt)),
         elapsed: (if $issue.readyAt != null and $issue.readyAt <= $issue.acceptedAt
                   then $issue.acceptedAt - $issue.readyAt else null end)};
    def metric($field):
      map(. as $issue | .records as $records
          | ($records | map(select(known($field))) | length) as $measured
          | {measured: $measured, value: ($records | count_values($field) | add),
             complete: ($measured > 0 and $measured == $issue.observed and ($issue.lowerBound | not))})
      | . as $issues | map(select(.complete) | .value) as $included
      | ($included | stats([10000, 100000, 1000000, 10000000])) + {
          measuredStarts: (map(.measured) | add // 0),
          includedIssues: ($included | length), excludedIssues: (length - ($included | length)),
          partial: ($issues | map(select(.complete | not) | .value | numbers) | add)
        };
    def cohort:
      . as $issues | [.[] | .records[]] as $records
      | {issues: length, observedStarts: (map(.observed) | add // 0),
         populationLowerBound: any(.[]; .lowerBound),
         completeSplitStarts: ([$records[] | select(. as $r | all(counters[]; . as $f | $r | known($f)))] | length),
         metrics: (reduce counters[] as $field ({};
           . + {($field): ($issues | metric($field))})),
         elapsed: (map(.elapsed | numbers) as $spans
           | ($spans | stats([3600, 14400, 86400, 604800]))
             + {includedIssues: ($spans | length), excludedIssues: (length - ($spans | length))}),
         byStageModel: ($records | by_model)};
    def category($period; $issue; $at; $order):
      if $issue.acceptedAt != null and $issue.acceptedAt >= $period.start
        and $issue.acceptedAt < $period.end and ($at < $issue.acceptedAt
          or ($at == $issue.acceptedAt and $order == true)) then "accepted"
      elif $at < $period.start or $at >= $period.end then null
      elif $issue == null then "unattributed"
      elif $issue.acceptedAt != null and ($at > $issue.acceptedAt
        or ($at == $issue.acceptedAt and $order == false)) then "afterAcceptance"
      elif $issue.acceptedAt == $at then "unknownAcceptance"
      elif $issue.history == false then "unknownAcceptance"
      else "open" end;
    def classified($period; $issues):
      . + {category: category($period; $issues[.issue]; .at; .beforeAcceptance)} | select(.category != null);

    .[1:] as $ledger
    | (if (.[0] | tracker) then .[0]
      else error("invalid usage report evidence") end) as $period
    | INDEX($period.issues[]; .issue) as $issues
    | ($period.events | unique_by([.issue, .stage, .id])) as $events
    | [$ledger[] | objects | . as $record
      | ($events | map(select(.issue == $record.issue and .stage == $record.stage and .id == $record.event))
         | first | .beforeAcceptance) as $order
      | {issue, stage, at: .started, record: ., beforeAcceptance: $order}] as $record_rows
    | [$events[] as $event
      | [$record_rows[].record | select(.issue == $event.issue and .stage == $event.stage
                                       and .event == $event.id)] as $linked
      | $event | {issue, stage, event: ., beforeAcceptance,
                  at: (if ($linked | length) == 1 then $linked[0].started else .at end)}]
      as $event_rows
    | ($record_rows + $event_rows | map(classified($period; $issues))) as $rows
    | [$period.issues[] | select(.acceptedAt != null and .acceptedAt >= $period.start and .acceptedAt < $period.end)
      | per_issue($rows)] as $accepted
    | {
        accepted: ($accepted | cohort),
        returned: ($accepted | map(select(.returned == true)) | cohort),
        unknownReturnHistory: ([$accepted[] | select(.returned == null)] | length),
        unreadableRecords: ([$ledger[] | nulls] | length),
        unknownAcceptanceHistory: ([$period.issues[] | select(.acceptedAt == null and (.history | not))] | length),
        outsideCohort: (reduce ["open","afterAcceptance","unknownAcceptance","unattributed"][] as $category
          ({}; . + {($category): ([$rows[] | select(.category == $category)]
            | group_by([.issue, .stage]) | map(observed)
            | {observedStarts: (map(.observed) | add // 0), populationLowerBound: any(.[]; .lowerBound),
               byStageModel: ([.[].records[]] | by_model)})}))
      }
    | if $period.populationComplete and .unreadableRecords == 0 then .
      else .accepted.populationLowerBound = true | .returned.populationLowerBound = true end
    | if $drill then .issues = ($accepted | map(. as $item | {issue, observed, lowerBound, elapsed, returned,
          metrics: (reduce counters[] as $field ({}; . + {($field): ([$item] | metric($field))})),
          byStageModel: (.records | by_model)}))
      else . end
  ' ;;

scratch-preview)
  [ "$#" -eq 0 ] || usage
  command -v python3 >/dev/null 2>&1 || { echo 'scratch preview unavailable: Python 3 is required' >&2; exit 3; }
  exec python3 - "$(dirname "$0")/resolve-config.sh" <<'PY'
import collections
import contextlib
import datetime
import hashlib
import json
import os
import re
import stat
import subprocess
import sys


def git(*args, extra_env=None, pass_fds=()):
    env = dict(os.environ, GIT_NO_LAZY_FETCH="1", GIT_OPTIONAL_LOCKS="0",
               GIT_NO_REPLACE_OBJECTS="1", GIT_TERMINAL_PROMPT="0")
    return subprocess.check_output(["git", "-c", "core.fsmonitor=false", *args],
                                   env=dict(env, **(extra_env or {})), pass_fds=pass_fds,
                                   stderr=subprocess.DEVNULL)


observed = datetime.datetime.now(datetime.timezone.utc)
report = {
    "scope": None, "observedAt": observed.isoformat(), "advisory": True,
    "coverage": "complete", "observedAllocatedBytes": 0,
    "estimatedReclaimableBytes": 0,
    "limits": ("Group sizes can overlap. Totals deduplicate device and inode. Allocations can "
               "include copy-on-write sharing and do not predict freed space. Other mounts are excluded."),
    "groups": [],
}
if not hasattr(os, "O_DIRECTORY") or not hasattr(os, "O_NOFOLLOW"):
    report.update(coverage="unavailable", observedAllocatedBytes=None, estimatedReclaimableBytes=None)
    report["limits"] += " This platform cannot open directories without following symlinks."
    print(json.dumps(report, indent=2))
    sys.exit(3)

directory = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW


def open_scope():
    common = os.fsdecode(git("rev-parse", "--path-format=absolute", "--git-common-dir")[:-1])
    report["scope"] = os.path.join(common, "tituskirch-skills", "work")
    try:
        with_fd = os.open(common, directory)
    except FileNotFoundError as error:
        raise ValueError("unreadable Git common directory") from error
    try:
        for name in ("tituskirch-skills", "work"):
            child = os.open(name, directory, dir_fd=with_fd)
            os.close(with_fd)
            with_fd = child
        os.listdir(with_fd)
    except BaseException:
        os.close(with_fd)
        raise
    return with_fd


RUN = r"[0-9]{10}-[0-9]+-[0-9a-f]{8}"
RUN_DIRECTORY = re.compile(rf"(?:(impl|implement|review-scratch|refine-scratch)-)?({RUN})")
RUNNER_DIRECTORY = re.compile(r"verify-run\.[A-Za-z0-9]{6}")
LOCK_BUCKETS = {"implement", "review", "refine", "gate", "push"}
OID = r"[0-9a-f]{40}(?:[0-9a-f]{24})?"
VERDICT = re.compile(rf"AI review — (accepted|changes requested|blocked|escalated)"
                     rf" \((?:[^)]+, )?(?:head|commit) ({OID})\)")
ISSUE_URL = re.compile(r"(https?://[^\s]+/repos/[^/]+/[^/]+/issues/)([1-9][0-9]*)")
DEFAULT_LABELS = {
    "approved": "approved", "implementing": "implementing", "awaitingReview": "awaiting review",
    "reviewing": "reviewing", "changesRequested": "changes requested", "escalated": "escalated",
    "accepted": "accepted", "blocked": "blocked", "refining": "refining",
    "awaitingApproval": "awaiting approval", "hold": "hold",
}


def load_config():
    raw = subprocess.check_output(["sh", sys.argv[1]])
    work = json.loads(raw or "{}").get("work") or {}
    configured = work.get("labels") or {}
    labels = {}
    for key, default in DEFAULT_LABELS.items():
        value = configured.get(key)
        if value is not False:
            labels[key] = (value if value is not None else "ai: " + default).lower()
    window = os.environ.get("WORKLOCK_STALE_AFTER") or (work.get("lock") or {}).get("staleAfter", "")
    return labels, int(window) if re.fullmatch(r"[0-9]+", str(window)) else 14400


def mount(fd):
    # st_dev alone cannot detect a bind mount of the same filesystem.
    try:
        with open(f"/proc/self/fdinfo/{fd}", encoding="ascii") as info:
            return next(line for line in info if line.startswith("mnt_id:")).strip()
    except (OSError, StopIteration):
        return None


def identity(st):
    return (st.st_dev, st.st_ino, st.st_mode, st.st_uid, st.st_nlink, st.st_size,
            st.st_blocks, st.st_mtime_ns, st.st_ctime_ns)


def fields(data):
    result = {}
    for line in data.splitlines():
        key, sep, value = line.partition("=")
        if sep:
            if key in result:
                raise ValueError("duplicate field")
            result[key] = value
    return result


def read_file(parent, name, device, mount_id, limit, probe=False):
    fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=parent)
    with os.fdopen(fd, "rb") as stream:
        st = os.fstat(fd)
        if (not stat.S_ISREG(st.st_mode) or st.st_dev != device or mount(fd) != mount_id
                or st.st_size > limit):
            raise ValueError("unreadable record")
        if probe:
            if not stream.read(64).lstrip().startswith((b"{", b"[", b"held\n", b"orphaned\n", b"reaped\n")):
                return b""
            stream.seek(0)
        data = stream.read(limit + 1)
        if len(data) > limit or identity(st) != identity(os.fstat(fd)):
            raise ValueError("changing record")
        return data


class Inventory:
    def __init__(self, root, common, trees):
        self.root = root
        self.common = common
        self.device = os.fstat(root).st_dev
        self.mount = mount(root)
        self.trees = trees
        self.groups = {}
        self.locks = {}
        self.unknown_lock = False
        self.scope_identity = identity(os.fstat(root))[:2]

    def error(self, group, reason):
        group["errors"].add(reason)

    def opened(self, parent, name, expected):
        fd = os.open(name, directory, dir_fd=parent)
        if identity(os.fstat(fd)) != identity(expected) or mount(fd) != self.mount:
            os.close(fd)
            raise ValueError("changed directory or mounted filesystem")
        return fd

    def group(self, parent, name, path, kind, run=None, skip=()):
        group = {"kind": kind, "run": run, "files": {}, "errors": set()}
        self.groups[path] = group
        self.walk(parent, name, path, group, skip)
        return group

    def walk(self, parent, name, path, group, skip=()):
        if path in self.trees and group["kind"] != "registered worktree":
            self.group(parent, name, path, "registered worktree")
            return
        try:
            st = os.stat(name, dir_fd=parent, follow_symlinks=False)
            if st.st_dev != self.device:
                self.error(group, "other filesystem")
                if group["kind"] == "lock records":
                    self.unknown_lock = True
                return
            if stat.S_ISDIR(st.st_mode):
                fd = self.opened(parent, name, st)
                try:
                    if name.endswith(".lock") and group["kind"] == "lock records":
                        self.lock_owner(fd, path)
                    for child in sorted(os.listdir(fd)):
                        if child not in skip:
                            self.walk(fd, child, f"{path}/{child}", group)
                    if identity(st) != identity(os.fstat(fd)):
                        self.error(group, "directory changed during observation")
                finally:
                    os.close(fd)
            elif group["kind"] == "lock records" and name.endswith(".lock"):
                self.unknown_lock = True
                self.locks[path] = ("", "uncertain activity", ())
            elif stat.S_ISREG(st.st_mode) and self.mount is not None:
                # A file itself can also be a mount point.
                fd = os.open(name, os.O_PATH | os.O_NOFOLLOW, dir_fd=parent)
                try:
                    if mount(fd) != self.mount or identity(st) != identity(os.fstat(fd)):
                        self.error(group, "changed file or mounted filesystem")
                        return
                finally:
                    os.close(fd)
            group["files"][path] = identity(st)
        except (OSError, ValueError, RecursionError):
            self.error(group, "unreadable, changed or mounted path")
            if group["kind"] == "lock records" and not any(
                    path == lock or path.startswith(lock + "/") for lock in self.locks):
                self.unknown_lock = True

    def lock_owner(self, fd, path):
        run = ""
        owner = {}
        try:
            lst = os.fstat(fd)
            data = read_file(fd, "owner", lst.st_dev, mount(fd), 16384)
            owner = fields(data.decode("utf-8"))
            if re.fullmatch(RUN, owner.get("run", "")):
                run = owner["run"]
            if not run or not owner.get("host") or not owner["refreshed"].isdigit():
                raise ValueError("malformed owner")
            refreshed = int(owner["refreshed"])
            age = int(observed.timestamp()) - refreshed
            activity = "probably orphaned" if age > stale_after else "held"
        except (OSError, ValueError, KeyError):
            activity = "uncertain activity"
            self.unknown_lock |= not run
        self.locks[path] = (run, activity, tuple(sorted((k, v) for k, v in owner.items() if k != "refreshed")))

    def tree_locks(self):
        for where in (self.common, *self.admin_dirs()):
            fd = os.open(where, directory)
            try:
                for name in ("tituskirch-skills", "work", "tree.lock"):
                    nxt = os.open(name, directory, dir_fd=fd)
                    os.close(fd)
                    fd = nxt
                self.lock_owner(fd, os.path.join(where, "tituskirch-skills/work/tree.lock"))
            except FileNotFoundError:
                pass
            finally:
                os.close(fd)

    def admin_dirs(self):
        path = os.path.join(self.common, "worktrees")
        try:
            fd = os.open(path, directory)
        except FileNotFoundError:
            return []
        try:
            return [os.path.join(path, name) for name in sorted(os.listdir(fd))]
        finally:
            os.close(fd)

    def scan(self):
        for name in sorted(os.listdir(self.root)):
            match = RUN_DIRECTORY.fullmatch(name)
            if name in self.trees:
                self.group(self.root, name, name, "registered worktree")
            elif name == "refine-proposals":
                self.group(self.root, name, name, "pending proposals")
            elif name in LOCK_BUCKETS or name.endswith(".lock"):
                self.group(self.root, name, name, "lock records")
            elif match:
                self.scan_run(name, match)
            else:
                self.group(self.root, name, name, storage_class(name))
        try:
            self.tree_locks()
        except (OSError, ValueError):
            self.unknown_lock = True
        return self

    def scan_run(self, name, match):
        run = {"name": name, "id": match[2], "completion": "unknown completion",
               "age": max(0, int(observed.timestamp()) - int(match[2].split("-")[0])),
               "problem": None, "revision": None}
        try:
            st = os.stat(name, dir_fd=self.root, follow_symlinks=False)
            if st.st_dev != self.device:
                raise ValueError("other filesystem")
            fd = self.opened(self.root, name, st)
        except (OSError, ValueError):
            self.group(self.root, name, name, "unknown scratch", run)
            self.error(self.groups[name], "unreadable run directory")
            return
        try:
            children = sorted(os.listdir(fd))
            run["identity"] = identity(st)
            self.group(self.root, name, name, "run directory", run, children)
            for child in children:
                path = f"{name}/{child}"
                if RUNNER_DIRECTORY.fullmatch(child) and path not in self.trees:
                    self.scan_runner(fd, child, path, run)
                else:
                    self.group(fd, child, path, storage_class(child), run)
            try:
                self.run_evidence(fd, children, run, match[1])
            except (OSError, ValueError, KeyError, TypeError, AttributeError):
                run["problem"] = "malformed or conflicting run evidence"
            if identity(os.fstat(fd)) != identity(st):
                run["problem"] = "run changed during observation"
        except OSError:
            self.error(self.groups.setdefault(name, {"kind": "unknown scratch", "run": run,
                                                     "files": {}, "errors": set()}),
                       "unreadable run directory")
        finally:
            os.close(fd)

    def scan_runner(self, parent, name, path, run):
        try:
            st = os.stat(name, dir_fd=parent, follow_symlinks=False)
            if st.st_dev != self.device:
                raise ValueError("other filesystem")
            fd = self.opened(parent, name, st)
        except (OSError, ValueError):
            self.group(parent, name, path, "unknown scratch", run)
            return
        try:
            evidence = self.group(parent, name, path, "verification evidence", run, ("src",))
            if "src" in os.listdir(fd):
                candidate = self.group(fd, "src", f"{path}/src", "source snapshot", run)
                candidate["privateRunner"] = stat.S_IMODE(st.st_mode) == 0o700
                candidate["indexIdentity"] = evidence["files"].get(f"{path}/index")
        except OSError:
            self.error(self.groups[path], "unreadable runner")
        finally:
            os.close(fd)

    def run_evidence(self, fd, children, run, prefix):
        limit = 8 * 1024 * 1024
        identities = run["evidenceIdentity"] = {}
        claims = set()
        issues, histories, reviews, requests = [], [], [], []
        revisions, bound_revisions = set(), set()
        interrupted = False
        station = {"impl": "implement", "implement": "implement", "review-scratch": "review"}.get(prefix)
        own_path = re.escape(os.path.join(report["scope"], run["name"]))
        for name in children:
            path = f'{run["name"]}/{name}'
            group = self.groups[path]
            info = group["files"].get(path)
            if not info or not stat.S_ISREG(info[2]) or info[5] > limit:
                continue
            data = read_file(fd, name, self.device, self.mount, limit, probe=True)
            if not data:
                continue
            try:
                record = json.loads(data)
            except (ValueError, UnicodeError):
                headline = data.split(b"\n", 1)[0].decode("ascii", errors="ignore")
                if station is None or headline not in {"held", "orphaned", "reaped"}:
                    continue
                stamp = fields(data.decode("utf-8"))
                issue = stamp.get("issue", "")
                if (stamp.get("run") != run["id"] or not re.fullmatch(r"[1-9][0-9]*", issue)
                        or not stamp.get("host") or not stamp.get("refreshed", "").isdigit()
                        or stamp.get("path") != os.path.join(report["scope"], station, f"{issue}.lock")):
                    raise ValueError("unbound claim")
                interrupted |= headline == "reaped"
                if "claim" in stamp:
                    first, _, last = stamp["claim"].partition(":")
                    claims.add((int(issue), int(first), int(last or first)))
            else:
                if isinstance(record, list):
                    events = [event for page in record for event in page] if record and all(
                        isinstance(page, list) for page in record) else record
                    if not events or not all(isinstance(event, dict) and "event" in event for event in events):
                        continue
                    histories.append(events)
                elif not isinstance(record, dict):
                    continue
                elif record.get("runner") == "verify-run.sh":
                    commit = record["source"].get("commit")
                    if commit is not None:
                        if not re.fullmatch(OID, commit):
                            raise ValueError("invalid source revision")
                        revisions.add(commit)
                        if re.search(rf'''(?:^|[\s'"]){own_path}(?=/|[\s'"]|$)''', record.get("command", "")):
                            bound_revisions.add(commit)
                elif "head" in record and "issue_url" in record:
                    requests.append(record)
                elif "number" in record and "labels" in record and "state" in record:
                    issues.append(record)
                elif isinstance(record.get("body"), str) and VERDICT.match(record["body"]) and "id" in record:
                    reviews.append(record)
                else:
                    continue
            identities[name] = info
            group["kind"] = "verification evidence"

        if len(claims) > 1:
            raise ValueError("conflicting claims")
        completed = False
        if claims:
            issue, claim, last = next(iter(claims))
            transitions = [{event["id"] for event in history if "id" in event} for history in histories]
            latest = max((max(events) for events in transitions if last in events), default=None)
            if latest is not None and station in LEASES:
                outcomes = {final_event(history, station, claim, last)
                            for history, events in zip(histories, transitions) if latest in events}
                if len(outcomes) != 1:
                    raise ValueError("conflicting final transitions")
                outcome = next(iter(outcomes))
                completed = outcome in EXITS[station] and final_issue(
                    [record for record in issues if record["number"] == issue], outcome)
        if station == "review" and bound_revisions:
            completed = review_finished(reviews, requests, issues, bound_revisions) or completed
        if interrupted and completed:
            raise ValueError("conflicting completion evidence")
        run["completion"] = "completed" if completed else "interrupted" if interrupted else "unknown completion"
        revisions = bound_revisions or revisions
        if len(revisions) > 1:
            raise ValueError("conflicting source revisions")
        if revisions:
            run["revision"] = next(iter(revisions))


def final_issue(issues, outcome, since=""):
    candidates = [record for record in issues if record.get("updated_at", "") >= since]
    latest = max((record.get("updated_at", "") for record in candidates), default=None)
    if latest is None:
        return False
    labels = {
        frozenset(label["name"].lower() for label in record["labels"]) & LIFECYCLE
        for record in candidates if record.get("updated_at", "") == latest and record["state"] == "open"
    }
    if labels != {frozenset({outcome})}:
        raise ValueError("conflicting final issue labels")
    return all(record["state"] == "open" for record in candidates if record.get("updated_at", "") == latest)


def review_finished(reviews, requests, issues, revisions):
    verdicts = {(record["id"], record["issue_url"], record["created_at"], *VERDICT.match(record["body"]).groups())
                for record in reviews if ISSUE_URL.fullmatch(record.get("issue_url", ""))}
    if not any(row[-1] in revisions for row in verdicts):
        return False
    if len(verdicts) != 1:
        raise ValueError("conflicting review verdicts")
    _, url, created, outcome, revision = next(iter(verdicts))
    prefix, number = ISSUE_URL.fullmatch(url).groups()
    linked = {int(number)}
    for request in requests:
        if request["issue_url"] == url and request["head"].get("sha") == revision:
            targets = re.findall(r"^(?:Closes|Fixes|Resolves) #([1-9][0-9]*)\s*$",
                                 request.get("body") or "", re.MULTILINE | re.IGNORECASE)
            linked.update(map(int, targets))
    snapshots = [record for record in issues
                 if record["number"] in linked and record.get("url") == f'{prefix}{record["number"]}']
    if len({record["number"] for record in snapshots}) > 1:
        raise ValueError("conflicting review issue links")
    label = LABELS.get("changesRequested" if outcome == "changes requested" else outcome)
    return label is not None and final_issue(snapshots, label, created)


def final_event(history, station, claim, last):
    events = [event for event in history if event.get("event") in {"labeled", "unlabeled"}
              and event["label"]["name"].lower() in LIFECYCLE]
    original = [event for event in events if event["id"] == claim]
    if (len(original) != 1 or original[0]["event"] != "labeled"
            or original[0]["label"]["name"].lower() != LEASES[station]
            or last < claim or last not in {event["id"] for event in events}):
        raise ValueError("missing claim")
    actor = original[0]["actor"]["id"]
    subsequent = [event for event in events if event["id"] > last]
    if not subsequent:
        return LEASES[station]
    if len(subsequent) != 2 or any(event["actor"]["id"] != actor for event in subsequent):
        raise ValueError("ambiguous transition")
    removal = {event["label"]["name"].lower() for event in subsequent if event["event"] == "unlabeled"}
    addition = {event["label"]["name"].lower() for event in subsequent if event["event"] == "labeled"}
    if removal != {LEASES[station]} or len(addition) != 1:
        raise ValueError("ambiguous transition")
    return next(iter(addition))


def storage_class(name):
    if re.search(r"(^|[-_.])(journal|transcript)([-_.]|$)", name):
        return "journal"
    if re.search(r"(^|[-_.])(store|cache|caches|node_modules)([-_.]|$)", name):
        return "cache or install"
    if re.search(r"(^|[-_.])(verify|gate|probe|verdict|claim|transition|events)([-_.]|$)", name):
        return "verification evidence"
    return "unknown scratch"


def registered_trees(scope):
    prefix = os.fsencode(scope + "/")
    output = git("worktree", "list", "--porcelain", "-z")
    return {os.fsdecode(row[9 + len(prefix):]) for row in output.split(b"\0")
            if row.startswith(b"worktree " + prefix)}


def external_links(files):
    counts = collections.Counter(info[:2] for info in files.values() if not stat.S_ISDIR(info[2]))
    return any(counts[info[:2]] != info[4] for info in files.values() if not stat.S_ISDIR(info[2]))


def locally_reachable(revision):
    return bool(git("for-each-ref", "--count=1", "--format=%(refname)", f"--contains={revision}"))


def source_matches(inv, path, group):
    # The runner's private staging directory and index corroborate the verifier's commit.
    # Check the whole snapshot against that Git tree before counting any of its allocation.
    revision = group["run"]["revision"]
    if not revision or not group.get("privateRunner") or inv.mount is None:
        return False
    if not locally_reachable(revision):
        return False
    expected = {}
    for row in git("ls-tree", "-r", "-z", revision).split(b"\0")[:-1]:
        info, name = row.split(b"\t", 1)
        mode, kind, oid = info.split()
        if kind != b"blob":
            return False
        expected[os.fsdecode(name)] = (mode, oid)
    run_name, runner_name, _ = path.split("/")
    with contextlib.ExitStack() as stack:
        def opened(parent, name, path_name):
            info = inv.groups[path_name]["files"][path_name]
            st = os.stat(name, dir_fd=parent, follow_symlinks=False)
            if info != identity(st):
                raise ValueError("source group changed")
            fd = inv.opened(parent, name, st)
            stack.callback(os.close, fd)
            return fd
        run = opened(inv.root, run_name, run_name)
        runner_path = f"{run_name}/{runner_name}"
        runner = opened(run, runner_name, runner_path)
        source = opened(runner, "src", path)
        index_identity = group["indexIdentity"]
        if index_identity is None:
            return False
        index = os.open("index", os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=runner)
        stack.callback(os.close, index)
        index_st = os.fstat(index)
        if (not stat.S_ISREG(index_st.st_mode) or identity(index_st) != index_identity
                or mount(index) != inv.mount
                or index_st.st_nlink != 1):
            return False
        recorded = {}
        for row in git("ls-files", "--stage", "-z", pass_fds=(index,),
                       extra_env={"GIT_INDEX_FILE": f"/proc/self/fd/{index}"}).split(b"\0")[:-1]:
            info, name = row.split(b"\t", 1)
            mode, oid, stage = info.split()
            if stage != b"0":
                return False
            recorded[os.fsdecode(name)] = (mode, oid)
        if expected != recorded:
            return False
        files = group["files"]
        file_paths = {name[len(path) + 1:] for name, info in files.items() if not stat.S_ISDIR(info[2])}
        dirs = {os.path.dirname(name) for name in expected}
        for parent in tuple(dirs):
            while parent:
                parent = os.path.dirname(parent)
                dirs.add(parent)
        tree_paths = {name[len(path) + 1:] for name, info in files.items() if stat.S_ISDIR(info[2])}
        if file_paths != expected.keys() or tree_paths - dirs:
            return False
        return match_snapshot(inv, source, path, files, expected, len(revision))


def match_snapshot(inv, fd, path, files, expected, width, relative=""):
    for name in os.listdir(fd):
        rel = os.path.join(relative, name)
        st = os.stat(name, dir_fd=fd, follow_symlinks=False)
        if files.get(f"{path}/{rel}") != identity(st):
            return False
        if stat.S_ISDIR(st.st_mode):
            child = inv.opened(fd, name, st)
            try:
                if not match_snapshot(inv, child, path, files, expected, width, rel):
                    return False
            finally:
                os.close(child)
            continue
        mode, oid = expected[rel]
        digest = hashlib.new("sha1" if width == 40 else "sha256", usedforsecurity=False)
        digest.update(f"blob {st.st_size}\0".encode())
        if stat.S_ISLNK(st.st_mode) and mode == b"120000":
            digest.update(os.readlink(os.fsencode(name), dir_fd=fd))
        elif stat.S_ISREG(st.st_mode) and mode == (b"100755" if st.st_mode & stat.S_IXUSR else b"100644"):
            child = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=fd)
            with os.fdopen(child, "rb") as stream:
                if mount(child) != inv.mount or identity(st) != identity(os.fstat(child)):
                    return False
                for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                    digest.update(chunk)
                if identity(st) != identity(os.fstat(child)):
                    return False
        else:
            return False
        if digest.hexdigest().encode() != oid:
            return False
    return True


def changed_owners(first, second):
    runs = set()
    for path in first.locks.keys() | second.locks.keys():
        old, new = first.locks.get(path), second.locks.get(path)
        if old != new:
            runs.update(row[0] for row in (old, new) if row)
    return runs


def describe_groups(first, second, activity_unknown, verified_sources, source_errors):
    observed_inodes = {}
    estimated_inodes = {}
    changed = changed_owners(first, second)
    run_inodes = collections.defaultdict(dict)
    unmeasured = collections.defaultdict(list)
    for path in sorted(first.groups.keys() | second.groups.keys()):
        group = first.groups.get(path) or second.groups[path]
        run = group["run"]
        kind = group["kind"]
        files = group["files"]
        errors = set(group["errors"])
        if first.groups.get(path) != second.groups.get(path):
            errors.add("group changed between observations")
        measurable = not errors
        activity = "unknown"
        completion = "unknown completion"
        if kind == "lock records":
            statuses = sorted({row[1] for lock, row in first.locks.items()
                               if lock == path or lock.startswith(path + "/")})
            activity = ", ".join(statuses) or "no live claim"
            if "uncertain activity" in statuses:
                errors.add("malformed or unreadable lock record")
        if run:
            statuses = sorted({row[1] for row in first.locks.values() if row[0] == run["id"]})
            activity = ", ".join(statuses) or "no live claim"
            if activity_unknown or run["id"] in changed:
                activity = "uncertain activity"
            completion = run["completion"]
            if run["problem"]:
                errors.add(run["problem"])
                completion = "unknown completion"
        if path in source_errors:
            errors.add("snapshot provenance could not be read")
        root_stat = files.get(path)
        age = None if root_stat is None else max(0, int(observed.timestamp()) - root_stat[7] // 10**9)
        inodes = {info[:2]: info[6] * 512 for info in files.values()}
        reason = {
            "registered worktree": "registered with Git; worktree cleanup owns this path",
            "pending proposals": "retained for later refinement passes",
            "lock records": "coordination records are protected",
            "verification evidence": "retained evidence or runner records",
            "journal": "retained run history",
            "cache or install": "shared or disposable purpose unproven",
            "run directory": "contains retained or separately classified groups",
            "unknown scratch": "disposable purpose unproven",
            "source snapshot": "snapshot provenance or content could not be established",
        }[kind]
        if errors:
            reason = "; ".join(sorted(errors))
            report["coverage"] = "incomplete"
        elif kind == "source snapshot":
            if activity != "no live claim":
                reason = "activity protects the snapshot"
            elif completion != "completed":
                reason = completion
            elif external_links(files):
                reason = "hard link outside the snapshot"
            elif path in verified_sources:
                kind, reason = "disposable source copy", None
                estimated_inodes.update(inodes)
        if measurable:
            observed_inodes.update(inodes)
        if run:
            if measurable:
                run_inodes[run["name"]].update(inodes)
            else:
                unmeasured[run["name"]].append(path)
        report["groups"].append({
            "path": path, "run": run["id"] if run else None,
            "ownership": "attributed by name" if run else "unattributed",
            "ageSeconds": run["age"] if run else age,
            "ageSource": "run name timestamp" if run else ("mtime" if age is not None else "unknown"),
            "activity": activity, "completion": completion, "storageClass": kind,
            "allocatedBytes": sum(inodes.values()) if measurable else None, "reason": reason,
        })
    for row in report["groups"]:
        name = row["path"]
        if row["run"] and "/" not in name:
            measured = run_inodes[name]
            row["allocatedBytes"] = sum(measured.values()) if measured else None
            row["unmeasuredGroups"] = unmeasured[name]
    report["observedAllocatedBytes"] = sum(observed_inodes.values())
    report["estimatedReclaimableBytes"] = sum(estimated_inodes.values())


def main():
    verified_sources = set()
    source_errors = set()
    try:
        root = open_scope()
    except FileNotFoundError:
        return 0
    except (OSError, ValueError, subprocess.SubprocessError):
        report.update(coverage="unavailable", observedAllocatedBytes=None,
                      estimatedReclaimableBytes=None)
        return 3
    with contextlib.ExitStack() as stack:
        stack.callback(os.close, root)
        common = os.path.dirname(os.path.dirname(report["scope"]))
        try:
            first = Inventory(root, common, registered_trees(report["scope"])).scan()
        except (OSError, subprocess.SubprocessError):
            report.update(coverage="unavailable", observedAllocatedBytes=None,
                          estimatedReclaimableBytes=None)
            return 3
        for path, group in first.groups.items():
            run = group["run"]
            if (group["kind"] != "source snapshot" or group["errors"] or run["problem"]
                    or run["completion"] != "completed" or first.unknown_lock
                    or external_links(group["files"])
                    or any(row[0] == run["id"] for row in first.locks.values())):
                continue
            try:
                if source_matches(first, path, group):
                    verified_sources.add(path)
            except (OSError, ValueError, KeyError, subprocess.SubprocessError):
                source_errors.add(path)
        activity_unknown = True
        try:
            final_root = open_scope()
            stack.callback(os.close, final_root)
            second = Inventory(final_root, common, registered_trees(report["scope"])).scan()
            activity_unknown = (first.unknown_lock or second.unknown_lock
                                or first.scope_identity != second.scope_identity)
        except (OSError, ValueError, subprocess.SubprocessError):
            second = Inventory(root, common, first.trees)
        if activity_unknown:
            report["coverage"] = "incomplete"
            report["limits"] += " Activity or inventory changed, or a lock could not be read."
        for path in tuple(verified_sources):
            try:
                still_reachable = locally_reachable(first.groups[path]["run"]["revision"])
            except subprocess.SubprocessError:
                still_reachable = False
            if not still_reachable:
                verified_sources.remove(path)
                source_errors.add(path)
        describe_groups(first, second, activity_unknown, verified_sources, source_errors)
    return 0


try:
    LABELS, stale_after = load_config()
except (OSError, ValueError, AttributeError, subprocess.SubprocessError):
    report.update(coverage="unavailable", observedAllocatedBytes=None, estimatedReclaimableBytes=None)
    report["limits"] += " The local work config could not be resolved."
    status = 3
else:
    LIFECYCLE = set(LABELS.values())
    LEASES = {station: LABELS[key] for station, key in
              (("implement", "implementing"), ("review", "reviewing")) if key in LABELS}
    EXITS = {
        "implement": {LABELS[key] for key in ("awaitingReview", "blocked", "escalated") if key in LABELS},
        "review": {LABELS[key] for key in ("accepted", "changesRequested", "blocked", "escalated") if key in LABELS},
    }
    status = main()
print(json.dumps(report, indent=2))
sys.exit(status)
PY
  ;;
worker-result)
  mode='' drain_run=''
  case ${1-} in
    --drain | --solo | --observe) [ -n "${2-}" ] || usage; mode=$1 drain_run=$2; shift 2 ;;
  esac
  [ "$#" -ge 4 ] && [ "$#" -le 5 ] || usage
  address=$1 station=$2 issue=$3 lock_ref=$4
  case $address in t[0-9a-z]*) case $address in *[!0-9a-z]*) usage ;; esac ;; *) usage ;; esac
  case $station in implement | review | refine) ;; *) usage ;; esac
  [ -n "$issue" ] && [ -n "$lock_ref" ] || usage
  previous=$(printf '%s\n' "${5-null}" | jq -sc '
    def time: type == "number" and . >= 0 and floor == .;
    def deadline: . == null or (time and . <= 9007199254740991);
    if length == 1 and (.[0] | . == null or (type == "object" and
      (if .hash == null then .since == null and .checkAt != null
       else (.hash | type == "string") and (.since | time) end)
      and (.checkAt | deadline) and (.silentAt | deadline)))
    then .[0] else error("invalid previous observation") end
  ') || exit 2
  timeout=15
  check_at=
  if [ -n "$drain_run" ]; then
    worker_drain_deadline || exit "$?"
    started=$(date +%s) || exit "$?"
    check_at=$(printf '%s\n' "$previous" | jq -r '.checkAt // empty') || exit 1
    check_at=${check_at:-$((started + 15))}
    left=$((deadline - started - 1))
    until_check=$((check_at - started))
    if [ "$until_check" -lt "$left" ]; then left=$until_check; fi
    if [ "$mode" = --solo ]; then
      silent_at=$(printf '%s\n' "$previous" | jq -r '.silentAt // empty') || exit 1
      if [ -n "$silent_at" ] && [ "$((silent_at - started))" -lt "$left" ]; then
        left=$((silent_at - started))
      fi
    fi
    if [ "$mode" = --observe ]; then timeout=0
    elif [ "$left" -lt "$timeout" ]; then timeout=$((left > 0 ? left : 0)); fi
  fi
  for poll in 1 2; do
    observation=
    waited=$(hc wait --json --timeout "$timeout" "$address") || exit "$?"
    waited=$(printf '%s\n' "$waited" | jq -sec --arg address "$address" '
      if length == 1 and (.[0] | .terminal == $address and (.reason | type) == "string"
        and (.ended | type) == "boolean" and (.turn | type) == "number"
        and (.reason != "exit" or .ended))
      then .[0] | if .reason == "exit" then . else {terminal, ended, reason, status, turn} end
      else error("invalid hc wait response") end') || exit 1
    reason=$(printf '%s\n' "$waited" | jq -r .reason) || exit 1
    status=$(printf '%s\n' "$waited" | jq -r .status) || exit 1
    case $reason:$status in
      message:*)
        observation=$previous
        if [ "$mode" = --drain ]; then
          observation=$(printf '%s\n' "$previous" | jq -c 'del(.checkAt) | if . == {} then null else . end') || exit 1
        fi
        report_worker working; exit ;;
      exit:* | status:done) break ;;
      *:blocked) report_worker indeterminate waiting-for-input; exit ;;
      *:error) report_worker indeterminate worker-error; exit ;;
      status:idle) if printf '%s\n' "$waited" | jq -e '.turn > 0' >/dev/null; then break; fi ;;
      timeout:* | not_started:* | status:working) ;;
      *) echo "unsupported hc wait response: $reason/$status" >&2; exit 1 ;;
    esac
    if [ "$mode" = --drain ]; then
      # Refresh the drain without moving the batch's progress check or rotating its workers.
      if [ "$reason" = timeout ] && [ "$timeout" -lt "$until_check" ]; then
        observation=$(printf '%s\n' "$previous" | jq -c --argjson at "$check_at" '. + {checkAt: $at}') || exit 1
        report_worker working; exit
      fi
      check_at=
    fi
    observe_working_worker || exit "$?"
    if [ -n "$silent_at" ] && [ "$now" -ge "$silent_at" ]; then
      report_worker indeterminate silent; exit
    fi
    # Keep the next progress check on the 15-second cadence, or give control back.
    check_at=$((now + 15))
    if [ "$mode:$poll:$reason:$status:$timeout" != --solo:1:timeout:working:15 ] ||
      [ "$check_at" -ge "$deadline" ] ||
      { [ -n "$silent_at" ] && [ "$check_at" -gt "$silent_at" ]; }
    then
      report_worker working; exit
    fi
    previous=$observation
  done
  screen=$(read_worker_screen 2000) || exit "$?"
  # The shortcuts footer identifies a dividerless Codex composer.
  transcript=$(printf '%s\n' "$screen" | jq -r '
    .text | split("\n")
    | if (map(select(test("[^ \t\r]"))) | last // "" | test("^ *(← for agents · )?\\? for shortcuts([[:space:]]|$)"))
      then (map(test("^ *›( |$)")) | rindex(true)) as $composer
        | if $composer == null then . else .[:$composer] end
      else . end
    | join("\n")') || exit 1
  if raw=$(printf '%s\n' "$transcript" | rendered_unit_result); then
    # Actual JSON newlines in strings are escaped. A physical line break inside a quoted
    # token is terminal wrapping, with the continuation indented by the renderer.
    parsed=$(printf '%s\n' "$raw" | jq -Rsc '
      . as $raw | try fromjson catch (
        $raw | gsub("(?s)(?<token>\"(?:[^\"\\\\]|\\\\.)*\")"; .token | gsub("\n[ \t]*"; ""))
        | fromjson
      )
    ' 2>/dev/null) ||
      { report_worker indeterminate malformed-result; exit; }
    problem=$(printf '%s\n' "$parsed" | unit_result_problem) || exit 1
    if [ -n "$problem" ]; then
      report_worker indeterminate "$problem"
    else
      result=$parsed report_worker result
    fi
  else
    case $? in
      3) problem=missing-result ;;
      4) problem=malformed-result ;;
      *) exit 1 ;;
    esac
    # A short history can still contain the whole result.
    if ! printf '%s\n' "$screen" | jq -e .complete >/dev/null; then
      problem=incomplete-read
    fi
    report_worker indeterminate "$problem"
  fi
  ;;

skill)
  [ "$#" -eq 1 ] || usage
  case ${1-} in
  resolving-merge-conflicts) key=work.resolveConflicts ;;
  diagnosing-bugs) key=work.diagnosingBugs ;;
  grilling) key=grilling ;;
  *) usage ;;
  esac
  enabled=$(sh "$(dirname "$0")/resolve-config.sh" --get "$key" --default true) || exit "$?"
  [ "$enabled" = false ] || printf '%s\n' "$1"
  ;;

feedback)
  config
  [ "$resolved" != '{}' ] || { echo pr; exit 0; }
  printf '%s' "$resolved" | jq -r '
    (if (.work | type) == "object" then .work else {} end)
    | .feedback // (if (.branch // "worktree") == "worktree" then "pr" else "issue" end)'
  ;;

worktree-remove)
  [ "$#" -eq 5 ] || usage
  loop=$1 ref=$2 run=$3 expected=$4 remote_ref=$5
  case $loop in implement | review) ;; *) usage ;; esac
  case $ref in '' | . | .. | *[!A-Za-z0-9._-]*) usage ;; esac
  case $remote_ref in refs/*) git check-ref-format "$remote_ref" || usage ;; *) usage ;; esac

  common=$(git rev-parse --path-format=absolute --git-common-dir) || exit 1
  tree="$common/tituskirch-skills/work/$loop-$ref"
  keep() { printf 'kept %s (%s)\n' "$tree" "$1"; exit 1; }
  # A sentinel distinguishes a failed Git read from a path absent from the registry.
  registered=$({ git worktree list --porcelain -z && printf read-ok; } |
    jq -Rrs --arg entry "worktree $tree" 'split("\u0000") | select(last == "read-ok") | index($entry) != null')
  case $registered in true) ;; false) keep 'not a registered worktree' ;; *) keep 'cannot read the worktree registry' ;; esac
  [ -d "$tree" ] && [ ! -L "$tree" ] || keep 'worktree directory missing or replaced'
  actual_common=$(git -C "$tree" rev-parse --path-format=absolute --git-common-dir) || keep 'cannot open worktree'
  [ "$actual_common" = "$common" ] || keep 'worktree directory belongs to another clone'
  script_dir=$(cd "$(dirname "$0")" && pwd) || keep 'cannot locate worklock.sh'
  if [ "$loop" = implement ]; then
    (cd "$tree" && sh "$script_dir/worklock.sh" heartbeat tree "$run" "$ref") >&2 || keep 'tree lock not owned'
  fi
  sh "$script_dir/worklock.sh" heartbeat "$loop:$ref" "$run" "$ref" >&2 || keep 'issue lock not owned'

  entries=$(git -C "$tree" ls-files -v) || keep 'cannot read the index'
  if printf '%s\n' "$entries" | grep -q '^[Sa-z] '; then keep 'index flags may hide changes'; fi
  changes=$(git -C "$tree" status --porcelain --untracked-files=all --ignore-submodules=none) || keep 'cannot read worktree status'
  [ -z "$changes" ] || keep 'worktree has uncommitted changes'
  # FETCH_HEAD belongs to this worktree. Avoid updating any shared remote-tracking ref.
  git -C "$tree" fetch --no-tags --no-recurse-submodules --refmap= origin "$remote_ref" >&2 || keep "cannot fetch origin $remote_ref"
  tip=$(git -C "$tree" rev-parse --verify 'FETCH_HEAD^{commit}') || keep "cannot read fetched origin $remote_ref"
  head=$(git -C "$tree" rev-parse --verify HEAD) || keep 'cannot read HEAD'
  [ "$head" = "$expected" ] || keep 'HEAD changed since eligibility was checked'
  git -C "$tree" merge-base --is-ancestor "$head" "$tip" || keep "HEAD not confirmed on origin $remote_ref"
  git worktree remove "$tree" >&2 || keep 'git worktree remove refused'
  printf 'removed %s\n' "$tree"
  ;;

approved)
  # A read piped into jq has to fail with the read, which takes pipefail. Nothing else here does.
  [ -n "${BASH_VERSION-}" ] || exec bash "$0" ${requested_target:+--forge-target "$requested_target"} approved "$@"
  tracker=${1-} n=${2-} iid=${2-} label=
  [ -n "$n" ] || usage
  config
  set -eo pipefail
  ready=$(label approved 'ai: approved')
  changes=$(label changesRequested 'ai: changes requested')
  case ${3-} in
  approved) claim=1 label=$ready ;;
  changesRequested) claim=1 label=$changes ;;
  rerun) claim= ;;
  review)
    claim=
    # Without an approval gate there is no approval to find.
    [ -n "$ready" ] || changes=
    ;;
  *) usage ;;
  esac
  case $tracker in github|gitlab) tracker_context "$tracker" || exit 1 ;; esac
  case $tracker in
  github)
# approved-revision:begin
# $n is the issue number, $ready the approved label, $changes the changes-requested one; either
# is empty where it is off. $claim is set where the issue is claimed from $label, which then has
# to stand. Prints one JSON verdict.
approved_revision() {
  # 1. The approval: who added $ready last, and when, also though a claim took it off since.
  #    $changes opens an issue for work and approves no text. Only where $ready was never added
  #    is the first $changes the approval, and with $ready off the last one. The label events
  #    are merged over ALL pages first — with --paginate a filter runs once per page, so a
  #    `last` inside it is the last of each page, not of the issue. `opened` is who set the
  #    $changes a re-work is claimed from: no approval of the text, but of the work going on.
  approval=$(gh api "repos/$repo/issues/$n/timeline" --hostname "$host" --paginate \
    --jq ".[] | select(.event == \"labeled\" or .event == \"unlabeled\")
          | {event, name: .label.name, login: .actor.login, id: .actor.id, at: .created_at}" |
    jq -sc --arg from "$label" --arg ready "$ready" --arg changes "$changes" --arg claim "$claim" '
      def is($l): $l != "" and (.name | test("\\A\\Q\($l | split("\\E") | join("\\E\\\\E\\Q"))\\E\\z"; "i")); # GitHub ignores case
      def added($l): map(select(is($l) and .event == "labeled"));
      def who: {login, id, at};
      sort_by(.at) | (map(select(is($from))) | last) as $open
      | if $claim != "" and $open.event != "labeled" then empty
        else (added($ready) | last) // (added($changes) | if $ready == "" then last else first end) // empty end
      | who + if $claim != "" and $from == $changes then {opened: ($open | who)} else {} end') || return 1
  [ -n "$approval" ] || { echo '{"approved":"none","why":"no standing label event for this label"}'; return 0; }

  # 2. Every revision of the body, over all pages. 100 is the page size, not the limit.
  history=$(gh api graphql --hostname "$host" --paginate -F o="${repo%%/*}" -F r="${repo#*/}" -F n="$n" -f query='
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
# $iid is the issue; $ready, $changes, $claim and $label are approved-revision's, and so is the
# rule. Prints the approval, then every change of the description since.
#
# Label events are not notes. They have an endpoint of their own, which says who added or
# removed which label and when.
approval=$(gitlab_rows "$api/issues/$iid/resource_label_events?per_page=100" "$host" |
  jq -c --arg from "$label" --arg ready "$ready" --arg changes "$changes" --arg claim "$claim" '
    def of($l): map(select($l != "" and .label.name == $l));
    def added($l): of($l) | map(select(.action == "add"));
    def who: {login: .user.username, id: .user.id, at: .created_at};
    sort_by(.created_at) | (of($from) | last) as $open
    | if $claim != "" and $open.action != "add" then null
      else (added($ready) | last) // (added($changes) | if $ready == "" then last else first end) end
    | if . == null then {approved: "none"}
      else {approved: "label"} + who + if $claim != "" and $from == $changes then {opened: ($open | who)} else {} end end')
printf '%s\n' "$approval"

# Who changed the description after that, and when — these ARE system notes. A checklist toggle
# is such a change, under a note of its own (`edit_kind` in triage-inbox's GitLab recipe).
at=$(printf '%s' "$approval" | jq -r '.at // empty')
[ -z "$at" ] || gitlab_rows "$api/issues/$iid/notes?sort=asc&per_page=100" "$host" |
  jq -c --arg at "$at" '
    def edited: .body // "" | gsub("<[^>]*>"; "") | sub("^\\s+"; "")
      | test("^changed the description") or test("^marked the (checklist item|task table item|task) ");
    map(select(.system and edited and .created_at > $at)
    | {login: .author.username, id: .author.id, at: .created_at})'
# approved-label:end
    ;;
  *) usage ;;
  esac
  ;;

select)
  if [ "${1-}" = review ]; then
    case ${2-} in github | gitlab) ;; *) usage ;; esac
    config
    tracker_context "$2" || exit 1
    review_label
    # partition reads these: in flight, parked, held, and nothing to withhold.
    ready=$review triage= refining= awaiting= theirs=
    working=$(label reviewing 'ai: reviewing') && blocked=$(label blocked 'ai: blocked') &&
      escalated=$(label escalated 'ai: escalated') && hold=$(optional_label "$2" hold) || exit 1
    if [ "$2" = github ]; then
      issues=$(github_issue_pages "$review") || exit 1
    else
      issues= page=1
      while
        rows=$(glab issue list "--label=$review" --per-page 100 --page "$page" --output json --repo "$web_url") || exit 1
        issues="$issues $rows"
        count=$(printf '%s' "$rows" | jq -s 'if length == 1 then .[0] | length else error("no issue list") end') || exit 1
        [ "$count" = 100 ]
      do page=$((page + 1)); done
    fi
    split=$(printf '%s' "$issues" | partition "$2") || exit 1
    printf '%s' "$split" | jq -c 'del(.withheld) + {truncated: false}'
    exit
  fi
  [ $# -eq 0 ] || usage
  config
  tracker_context github || exit 1
  inputs github
  issues=$(github_issue_pages "$ready") || exit 1
  if [ -n "$ready" ] && [ -n "$chreq" ]; then
    changes=$(github_issue_pages "$chreq") || exit 1
    issues="$issues
$changes"
  fi
  split=$(printf '%s' "$issues" | partition github) || exit 1
  printf '%s' "$split" | jq -c '{truncated: false} + .'
  ;;

partition)
  inputs gitlab
  partition gitlab
  ;;

task)
  if [ "${1-}" = help ]; then
    cat <<'HELP'
work-loop.sh task
  limits
  begin|continue TASK [LIMIT]
  drain TASK STAGE DRAIN [SCOPE_JSON CONCURRENCY]
  admit TASK ID STAGE ITEM REVISION DRAIN [MUTEX_JSON] [CEILING WORKER_IDS_JSON]
  finish TASK ID [OUTCOME [issue-local]] [WORKER_PROOFS_JSON]
  reserve-merge TASK ID SUBMISSION FULL_TARGET_COMMIT
  resolve-merge TASK SUBMISSION refused|queued|merged

See Rolling admission for dispatch. Only admitted launches. Reconcile
outstanding with its original ID. Only reserved allows a merge submission.
HELP
    exit
  fi
  if [ "${1-}" = limits ] && [ "$#" -eq 1 ]; then
    config --task-limits
    printf '%s\n' "$resolved"
    exit
  fi
  target=null
  if [ "${1-}" = reserve-merge ] && [ "$#" -eq 5 ]; then
    governing=$(git rev-parse --verify --end-of-options "$5^{commit}") || exit 1
    [ "$governing" = "$5" ] || { echo "task allowance: pass the full governing commit ID" >&2; exit 1; }
    config --revision "$governing" --committed-only --task-limits
    target=$resolved
  fi
  config --task-limits
  common=$(git rev-parse --path-format=absolute --git-common-dir) || exit 1
  umask 077
  python3 - "$common" "$resolved" "$target" "$@" <<'PY'
import json
from pathlib import Path
import re
import sqlite3
import sys

STAGES = {
    "implement": "work", "review": "work", "refine": "work",
    "triageInbox": "triageInbox", "mergeDeps": "mergeDeps",
}
STOP_OUTCOMES = {"noStart", "error", "gateUnavailable"}


def minimum(*values):
    return min((value for value in values if value is not None), default=None)


def balance(limit, used):
    return None if limit is None else max(0, limit - used)


def report(record):
    admissions = list(record["admissions"].values())
    operations = list(record["merges"].values())
    count = len(admissions)
    limits = record["limits"]
    allowance = minimum(limits["taskAllowance"], record["request"])
    stages = {}
    for stage, key in STAGES.items():
        limit = limits[key] if stage != "mergeDeps" else None
        used = sum(row["stage"] == stage for row in admissions)
        stages[stage] = {"limit": limit, "used": used, "remaining": balance(limit, used),
                         "drainLimit": minimum(10, limit) if stage != "mergeDeps" else None}
    consumed = [row for row in operations if row["state"] in ("queued", "merged")]
    uncertain = [row for row in operations if row["state"] == "reserved"]
    return {
        "limits": limits, "requestLimit": record["request"], "allowance": allowance,
        "used": count, "remaining": balance(allowance, count), "stages": stages,
        "outstanding": [row for row in admissions if not row["finished"]],
        "merges": {"limit": limits["mergeDeps"], "used": len(consumed),
                   "remaining": balance(limits["mergeDeps"], len(consumed) + len(uncertain)),
                   "uncertain": uncertain,
                   "queued": [row for row in consumed if row["state"] == "queued"]},
    }


def words(raw):
    value = json.loads(raw)
    if not isinstance(value, list) or not all(isinstance(word, str) and word for word in value):
        raise ValueError("expected a JSON array of nonempty strings")
    return value


def drain_rows(record, stage, drain):
    return [row for row in record["admissions"].values()
            if (row["stage"], row["drain"]) == (stage, drain)]


def stopping_attempt(rows):
    return next((row for row in rows if row.get("outcome") in STOP_OUTCOMES
                 and not row.get("issueLocal")), None)


def positive(raw):
    if not re.fullmatch(r"[1-9][0-9]*", raw):
        raise ValueError("expected positive concurrency")
    return int(raw)


def weight(row, drain=None):
    if "workers" in row:
        return len(row["workers"])
    return 1 + (row["stage"] == "refine" and row["drain"] != drain)


def bounded_drain(record, args):
    stage, drain = args[:2]
    if STAGES.get(stage) != "work":
        raise ValueError("stage does not support a bounded drain")
    drains = record.setdefault("drains", {}).setdefault(stage, {})
    rows = drain_rows(record, stage, drain)
    binding = drains.get(drain)
    if len(args) == 4:
        scope = words(args[2])
        if len(scope) != len(set(scope)) or not all(re.fullmatch(r"[^:\s]+:[^\s]+", item) for item in scope):
            raise ValueError("bounded drain requires unique qualified items")
        requested = {"scope": scope, "concurrency": positive(args[3])}
        if binding is None and not rows:
            drains[drain] = binding = requested
        elif binding != requested:
            raise ValueError("cannot change or retrofit a drain binding")
    if binding is None:
        raise ValueError("missing bounded drain; reconcile before dispatch")
    attempted = {row["item"] for row in rows}
    return {**binding, "stage": stage, "id": drain, "attempts": rows,
            "stopped": stopping_attempt(rows),
            "remainingItems": [item for item in binding["scope"] if item not in attempted]}


def admit(record, status, args, disabled):
    ident, stage, item, revision, drain = args[:5]
    stage_key = STAGES.get(stage)
    if stage_key is None:
        raise ValueError("unknown admission stage")
    binding = record.get("drains", {}).get(stage, {}).get(drain)
    weighted = len(args) >= 7
    mutex_arg = args[5:-2] if weighted else args[5:]
    workers = words(args[-1]) if weighted else []
    if weighted and (stage_key != "work" or not 1 <= len(workers) <= 1 + (stage == "refine")
                     or len(set(workers)) != len(workers) or any(not w.strip() for w in workers)):
        raise ValueError("invalid worker IDs")
    ceiling = positive(args[-2]) if weighted else None
    if (binding is not None) != bool(mutex_arg):
        raise ValueError("bound drain and mutex array must agree")
    admissions = record["admissions"]
    prior = admissions.get(ident)
    if prior:
        same_drain = prior.get("mutex") is None or prior["drain"] == drain
        if not same_drain or (prior["stage"], prior["item"], prior["revision"]) != (stage, item, revision):
            raise ValueError("admission ID has a different binding")
        if weighted and prior.get("workers") != workers:
            raise ValueError("worker ID binding changed")
        return {"state": "finished" if prior["finished"] else "outstanding", "admission": prior}
    if stage_key in disabled:
        return {"state": "disabled", "stage": stage}
    if binding is not None and item not in binding["scope"]:
        return {"state": "outsideScope"}
    for row in status["outstanding"]:
        if (row["stage"], row["item"]) == (stage, item):
            return {"state": "outstanding", "admission": row}
    scope = status["stages"][stage]
    if status["remaining"] == 0:
        limit = "request" if record["request"] == status["allowance"] else "taskAllowance"
        return {"state": "exhausted", "limit": limit}
    if scope["remaining"] == 0:
        return {"state": "exhausted", "limit": stage_key + ".cap"}
    rows = drain_rows(record, stage, drain)
    drain_limit = scope["drainLimit"]
    if binding is None and drain_limit is not None and len(rows) >= drain_limit:
        return {"state": "drainLimit", "limit": drain_limit}
    admission = {"id": ident, "stage": stage, "item": item, "revision": revision,
                 "drain": drain, "finished": False}
    if binding is not None:
        if any(row["item"] == item for row in rows):
            return {"state": "attempted"}
        stop = stopping_attempt(rows)
        if stop:
            return {"state": "stopped", "admission": stop}
    active = [row for row in status["outstanding"] if STAGES[row["stage"]] == "work"]
    if binding is not None:
        peers = [row for row in active if row["stage"] == stage]
        if sum(weight(row, drain) for row in peers) + (len(workers) or 1) > binding["concurrency"]:
            return {"state": "capacity"}
        mutex = words(mutex_arg[0])
        for row in peers:
            if mutex and ("mutex" not in row or set(mutex).intersection(row["mutex"])):
                return {"state": "mutex", "admission": row}
        admission["mutex"] = mutex
    if weighted:
        if any(set(workers).intersection(row.get("workers", ())) for row in admissions.values()):
            raise ValueError("worker ID already reserved")
        occupied = sum(map(weight, active))
        if occupied + len(workers) > ceiling:
            return {"state": "capacity", "occupied": occupied, "limit": ceiling}
        admission["workers"] = workers
    admissions[ident] = admission
    return {"state": "admitted", "admission": admission}


def finish(record, args):
    row = record["admissions"][args[0]]
    binding = record.get("drains", {}).get(row["stage"], {}).get(row["drain"])
    workers = row.get("workers")
    if workers:
        proof = json.loads(args.pop()) if len(args) > 1 else None
        if (not isinstance(proof, list) or len(proof) != len(workers)
            or {entry["id"] for entry in proof} != set(workers)
            or any(entry["state"] not in ("ended", "noStart")
                   or not isinstance(entry["proof"], str) or not entry["proof"].strip()
                   for entry in proof)):
            raise ValueError("incomplete worker proofs")
        if not row["finished"]:
            row["settlements"] = proof
    if binding is not None:
        if (len(args) not in (2, 3) or args[1] in ("indeterminate", "working", "starting", "live")
                or not re.fullmatch(r"[A-Za-z][A-Za-z0-9]*", args[1])):
            raise ValueError("bounded admission needs a confirmed outcome")
        issue_local = len(args) == 3
        if issue_local and (row["stage"] != "refine" or args[1:] != ["error", "issue-local"]):
            raise ValueError("issue-local requires a bounded refinement error")
        if row["finished"] and (row["outcome"], row.get("issueLocal", False)) != (args[1], issue_local):
            raise ValueError("cannot replace the recorded result")
        row["outcome"] = args[1]
        if issue_local:
            row["issueLocal"] = True
    elif len(args) != 1:
        raise ValueError("outcome argument requires a bounded admission")
    row["finished"] = True


def reserve_merge(record, status, args, disabled):
    ident, submission = args[:2]
    admissions = record["admissions"]
    merges = record["merges"]
    admission = admissions.get(ident)
    if not admission or admission["stage"] != "mergeDeps":
        raise ValueError("merge submission needs its assessment admission")
    prior = merges.get(submission)
    if prior:
        if prior["admission"] != ident:
            raise ValueError("submission ID has a different binding")
        return {"state": "pending" if prior["state"] == "reserved" else prior["state"]}
    if "mergeDeps" in disabled or admission["finished"]:
        raise ValueError("merge submission needs an active assessment")
    for row in merges.values():
        if row["item"] == admission["item"] and row["state"] != "refused":
            return {"state": "pending" if row["state"] == "reserved" else row["state"],
                    "submission": row}
    if status["merges"]["remaining"] == 0:
        return {"state": "exhausted", "limit": "mergeDeps.cap"}
    merges[submission] = {"id": submission, "admission": ident, "item": admission["item"],
                          "revision": admission["revision"], "state": "reserved"}
    return {"state": "reserved", "submission": merges[submission]}


def resolve_merge(record, args):
    submission, verdict = args
    row = record["merges"][submission]
    current = row["state"]
    if current == verdict:
        return
    if (current == "reserved" and verdict in ("refused", "queued", "merged")) or (
        current == "queued" and verdict == "merged"
    ):
        row["state"] = verdict
    else:
        raise ValueError("cannot replace the recorded merge outcome")


def run(directory, config, target, action, task, args):
    sizes = {"begin": (0, 1), "continue": (0, 1), "drain": (2, 4), "admit": (5, 6, 7, 8), "finish": (1, 2, 3, 4),
             "reserve-merge": (3,), "resolve-merge": (2,)}
    if action not in sizes or len(args) not in sizes[action] or not task or not all(args):
        raise ValueError("invalid task command (see task help)")
    request = None
    if action in ("begin", "continue") and args:
        if not re.fullmatch(r"[0-9]+", args[0]):
            raise ValueError("request limit must be a nonnegative integer")
        request = int(args[0])
    disabled = config.pop("disabled")
    config["mergeDeps"] = config["mergeDeps"] or 5
    folder = Path(directory) / "tituskirch-skills" / "work"
    if action == "begin":
        folder.mkdir(parents=True, exist_ok=True)
    mode = "rwc" if action == "begin" else "rw"
    db = (folder / "task-allowance.sqlite3").as_uri()
    with sqlite3.connect(f"{db}?mode={mode}", uri=True) as conn:
        conn.execute("BEGIN IMMEDIATE")
        if action == "begin":
            conn.execute("CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY, record TEXT NOT NULL)")
            record = {"version": 1, "limits": config, "request": request, "admissions": {}, "merges": {}}
            conn.execute("INSERT INTO tasks VALUES (?, ?)", (task, json.dumps(record)))
        else:
            row = conn.execute("SELECT record FROM tasks WHERE id = ?", (task,)).fetchone()
            if row is None:
                raise ValueError("unknown task; reconcile its record before continuing")
            record = json.loads(row[0])
            if record["version"] != 1:
                raise ValueError("unsupported task record version")
            for key, limit in config.items():
                record["limits"][key] = minimum(record["limits"][key], limit)
            record["request"] = minimum(record["request"], request)

        result = {}
        if action == "drain":
            result = {"drain": bounded_drain(record, args)}
        elif action == "admit":
            result = admit(record, report(record), args, disabled)
        elif action == "finish":
            finish(record, args)
        elif action == "reserve-merge":
            if "mergeDeps" in target["disabled"]:
                raise ValueError("merge submissions are disabled on the governing target")
            record["limits"]["mergeDeps"] = minimum(record["limits"]["mergeDeps"], target["mergeDeps"])
            result = reserve_merge(record, report(record), args, disabled)
        elif action == "resolve-merge":
            resolve_merge(record, args)
        result = {"task": task, **report(record), **result}
        conn.execute("UPDATE tasks SET record = ? WHERE id = ?", (json.dumps(record), task))
    print(json.dumps(result))


try:
    if len(sys.argv) < 6:
        raise ValueError("task action and ID are required (see task help)")
    run(sys.argv[1], json.loads(sys.argv[2]), json.loads(sys.argv[3]), sys.argv[4], sys.argv[5], sys.argv[6:])
except (OSError, sqlite3.Error, ValueError, KeyError, TypeError) as error:
    print(f"task allowance: {error}", file=sys.stderr)
    sys.exit(1)
PY
  ;;

# Stack snapshot (GitHub worktree only)
#
# Supply facts from one fresh read, never from a proposal or a PR's description alone:
# - forgeRepository and repoId: verified GitHub qualified name and numeric ID from
#   resolve-config.sh --forge for origin. trunk is pr.base; issue is the selected number.
# - issues: {number,state,held,lifecycle,handoff,prerequisites,approval} for the selected
#   issue and each predecessor. Read open/closed and the full label set, using configured
#   labels and normal eligibility and authority rules. Contradictions fail the read.
#   handoff requires the completed implement hand-off for this very PR and published head,
#   recorded by the owning workflow, in addition to the predecessor's current lifecycle.
# - prerequisites: complete blockedBy (page the GraphQL connection, check errors and
#   identity); entries {repoId,number,landed}. Use ordinary landing proof and retain any
#   unreadable/unsatisfied edge as a deferral. Ignore parent/subissue ordering here.
# - approval: {parent,revision} only for an exact, top-level paragraph Stack-on: OWNER/REPO#N
#   in the authorized approved revision (one declaration, outside code/quotes). Read the
#   revision with approved github, verify the approver as usual, and fingerprint its exact
#   text with git hash-object --stdin (SHA-1). Re-resolve on each pass. Do not infer this
#   from other text, editor-only changes, comments, a milestone or the blockedBy edge.
#   The declaration authorizes stacking a code dependency and the ordinary native
#   linkage needed for it, within the pull-request ownership and write guards.
# - pulls: same-repo issue timeline candidates, read via repos/OWNER/REPO/pulls/NUMBER;
#   carry all candidates in the issue branch namespace (including closed/merged/forks)
#   with the selected issue number added as issue. Never pick one among multiple matches.
# - native: exhaustive native membership reads from pull-request's GitHub recipe. Read all
#   candidate members, not just the child. Require consistent membership, one stack ID
#   and number, fresh detailed response, linked prefix/suffix, and same PR metadata from
#   each independent read. Only a complete, supported empty lookup gives JSON null.
# - refs: branch name -> SHA from a fresh remote ref read, for all open members and
#   trunk; ancestry: [parentSHA,childSHA] pairs proven with git merge-base --is-ancestor
#   on fetched immutable objects, agreeing with the API bases; equality is insufficient.
# - previous: null, or the binding for the evidence being used. Record it in the hand-off
#   and verdict next to exact-head evidence. Use the latest authoritative binding as
#   history for continuity, including after a refresh. landed lists PR numbers proved
#   merged by an authorized actor into trunk. Include recorded landedLayers and any
#   newly merged layers even if GitHub removed them. For a root review, trunkBase is
#   its unique merge base with published trunk. Refresh gate and CI evidence on binding
#   changes, including when the child SHA is unchanged.
#
# A snapshot failure stops only that layer. Selection keeps it unleased; work underway
# uses its lease-return/blocked route. Before a native write, also re-prove the #711
# plan, actor, ownership, old stack prefix, strict ancestry of the proposed head and
# unique matching draft. Any partly completed write is reconciled from fresh live
# reads, reusing verified artifacts and never retargeting or rewriting branches.

stack-check)
  [ "$#" -eq 1 ] || usage
  case $1 in start | bind | landing) ;; *) usage ;; esac
  jq -sec --arg mode "$1" '
    def positive: type == "number" and . > 0 and floor == .;
    def sha: type == "string" and test("\\A[0-9a-f]{40}\\z");
    def branch: type == "string" and length > 0;
    def distinct: length == (unique | length);
    def stop($reason): $reason + "\n" | halt_error(1);

    (if length != 1 then stop("missing stack snapshot") else first end) as $s
    | def ticket($n):
        [$s.issues[] | select(.number == $n)]
        | if length == 1 then first else stop("missing or ambiguous issue #\($n)") end;
      def pull($n):
        [$s.pulls[] | select(.issue == $n)]
        | if length == 1 then first else stop("missing or ambiguous PR for issue #\($n)") end;
      def identity:
        {issue, pr: .number, branch: .head.ref, sha: .head.sha};
      def same_repo:
        .head.repo.id == $s.repoId and .base.repo.id == $s.repoId;
      def valid_pull($n):
        (.issue | positive) and (.number | positive) and same_repo
        and (.head.ref | startswith("ai/\($n)-")) and (.head.sha | sha)
        and (.base.ref | branch) and .head.ref != $s.trunk;
      def live:
        .state == "open" and .merged_at == null and $s.refs[.head.ref] == .head.sha;
      def handoff:
        .state == "open" and .held == false and .handoff == true
        and (.lifecycle | IN("awaitingReview", "reviewing", "accepted"));
      def pending:
        if (.prerequisites | type) != "array" or any(.prerequisites[];
          (.number | positive | not) or (.repoId | positive | not) or (.landed | type) != "boolean")
        then stop("unreadable prerequisites for issue #\(.number)")
        else [.prerequisites[] | select(.landed == false)] end;
      def parent($edges):
        if ($edges | length) == 1 and $edges[0].repoId == $s.repoId
          and $edges[0].number == .approval.parent and (.approval.revision | sha)
        then $edges[0].number
        else stop("issue #\(.number) has an unlanded dependency without one authorized stack edge") end;
      def walk($n; $seen; $published):
        if ($seen | index($n)) != null then stop("stack dependency cycle at issue #\($n)") else . end
        | ticket($n) as $issue | ($issue | pending) as $edges
        | if $issue.held != false or $issue.state != "open" then stop("issue #\($n) is held or closed")
          elif ($seen | length) > 0 and ($issue | handoff | not)
          then stop("predecessor issue #\($n) has no eligible handoff") else . end
        | (if ($edges | length) == 0 then []
           else ($issue | parent($edges)) as $p | walk($p; $seen + [$n]; true) end) as $below
        | if $published then
            pull($n) as $pr
            | if ($pr | valid_pull($n) and live | not) then stop("PR #\($pr.number) has an invalid or unpublished head")
              elif ($below | length) == 0 then
                if $pr.base.ref == $s.trunk then . else stop("PR #\($pr.number) does not target trunk") end
              elif $pr.base.ref != $below[-1].branch or
                (any($s.ancestry[]; . == [$below[-1].sha, $pr.head.sha]) | not) or $below[-1].sha == $pr.head.sha
              then stop("PR #\($pr.number) diverges from its published predecessor") else . end
            | $below + [$pr | identity + {base: .base.ref, revision: ($issue.approval.revision // null)}]
          elif ($below | length) == 0 then stop("no unlanded stack predecessor") else $below end;
      def member:
        {pr: .number, branch: .head.ref, sha: .head.sha, base: .base.ref};
      def verified_merge($layer):
        pull($layer.issue)
        | valid_pull($layer.issue) and identity == ($layer | del(.base, .revision))
          and .state == "closed" and (.merged_at | branch) and .base.ref == $s.trunk
          and ($s.landed | index($layer.pr)) != null;
      def prefix_removed($chain):
        $s.history.layers as $history
        | [$history[] | . as $old | select(all($chain[]; .issue != $old.issue))];
      def landed_prefix($chain):
        ($s.history.landedLayers // []) + prefix_removed($chain);
      def continuity($chain):
        if $s.history == null then .
        else
          $s.history as $old | prefix_removed($chain) as $removed
          | if $old.repoId != $s.repoId or $old.forgeRepository != $s.forgeRepository
              or $old.trunk != $s.trunk or $old.issue != $s.issue
              or ($old.stack.id | positive | not) or ($old.stack.number | positive | not)
              or ($s.native != null and ($old.stack != ($s.native | {id, number})))
            then stop("native stack identity changed while reconciling")
            elif any(landed_prefix($chain)[]; verified_merge(.) | not)
            then stop("removed predecessor lacks a matching authorized trunk merge")
            elif ($old.layers | map({issue, pr, branch})) !=
              (($removed + $chain) | map({issue, pr, branch}))
            then stop("remaining stack order or PR identity changed") else . end
        end;
      def draft_to_reuse($parent):
        if any($s.pulls[]; .issue == $s.issue) then
          pull($s.issue)
          | if valid_pull($s.issue) and live and .draft == true and .base.ref == $parent.branch
              and .head.sha != $parent.sha and (.head.sha as $tip | any($s.ancestry[]; . == [$parent.sha, $tip]))
            then identity else stop("existing child PR does not match the unpublished layer plan") end
        else null end;
      def binding($chain):
        {repoId: $s.repoId, forgeRepository: $s.forgeRepository, trunk: $s.trunk, issue: $s.issue,
         revision: (ticket($s.issue) | .approval.revision // null),
         stack: (if $s.native == null then $s.history.stack else ($s.native | {id, number}) end),
         diffBase: (if $mode == "start" then $chain[-1].sha
           elif ($chain | length) > 1 then $chain[-2].sha
           elif ($s.trunkBase | sha) and $s.trunkBase != $chain[-1].sha then $s.trunkBase
           else stop("missing distinct trunk merge base") end),
         parent: ($chain[if $mode == "start" then -1 else -2 end] | del(.base, .revision)),
         draft: (if $mode == "start" then draft_to_reuse($chain[-1]) else null end),
         layers: $chain,
         landedLayers: (if $s.history == null then [] else landed_prefix($chain) end)};
      def landing:
        $s.previous as $accepted
        | if ($accepted | type) != "object" or $accepted.action != "bound"
            or $accepted.repoId != $s.repoId or $accepted.forgeRepository != $s.forgeRepository
            or $accepted.trunk != $s.trunk or $accepted.issue != $s.issue
            or ($accepted.stack.id | positive | not) or ($accepted.stack.number | positive | not)
            or ($accepted.layers | type) != "array" or $accepted.layers[-1].issue != $s.issue
            or (ticket($s.issue) |
              .held != false or .lifecycle != "accepted" or .state != "open"
              or (.approval.revision // null) != $accepted.revision)
          then stop("missing matching stack acceptance") else . end
        | if any(($accepted.landedLayers // [])[], $accepted.layers[]; verified_merge(.) | not)
          then stop("accepted stack layers lack authorized matching trunk merges")
          else $accepted + {action: "landed"} end;
      def membership($chain):
        if $s.native == null then
          if $mode == "start" and ($chain | length) == 1 then "create"
          elif $mode == "bind" and ($chain | length) == 1
            and $s.history != null and (landed_prefix($chain) | length) > 0
          then "bound"
          else stop("missing native stack membership") end
        else
          $s.native as $native | $native.pull_requests as $members
          | if ($native.id | positive | not) or ($native.number | positive | not)
              or $native.open != true or $native.base.ref != $s.trunk or ($members | type) != "array"
              or ($members | length) < 1 or ([$members[].number] | distinct | not)
              or ([$members[].head.ref] | distinct | not)
              or any(range(0; $members | length); . as $i | $members[$i] |
                (.number | positive | not) or (same_repo | not)
                or .base.ref != (if $i == 0 then $s.trunk else $members[$i-1].head.ref end))
              or [$members[:($chain|length)][] | member] != [$chain[] | del(.issue, .revision)]
            then stop("native stack order, trunk, parent or head does not match the issue chain")
            elif $mode == "start" and ($members | length) != ($chain | length)
            then stop("the predecessor is not the native stack tip")
            elif $mode == "start" then "append" else "bound" end
        end;

      if ($s.repoId | positive | not) or ($s.forgeRepository | type != "string" or
        (test("^[a-z0-9.-]+(:[0-9]+)?/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+\\z") | not))
        or ($s.trunk | branch | not) or ($s.issue | positive | not)
        or ($s | any(.issues, .pulls, .ancestry; type != "array"))
        or ($s.refs | type) != "object" or ($s.refs[$s.trunk] | sha | not)
        or ($s.landed | type) != "array" or ($s | has("native") | not)
      then stop("invalid stack snapshot") else . end
      | if $mode == "landing" then landing else
        walk($s.issue; []; $mode != "start") as $chain
      | continuity($chain)
      | membership($chain) as $action
      | binding($chain) as $current
      | if $s.previous != null and ($s.previous | del(.action)) != $current
        then stop("stack evidence changed; refresh the parent-to-layer diff, gate and CI")
        else $current + {action: $action} end
        end'
  ;;

landing)
  [ "$#" -eq 1 ] || usage
  case $1 in preview | submit | reconcile | proof) ;; *) usage ;; esac
  plan=$(jq -sec --arg mode "$1" '
    def word: type == "string" and length > 0;
    def number_id: type == "number" and . > 0 and floor == .;
    def sha: type == "string" and test("\\A[0-9a-f]{40}\\z");
    def matches($pattern): type == "string" and test($pattern);
    def identity: {issue, pr, node, branch, base, sha, verdict, stack};
    if length != 1 then error("expected one landing snapshot") else first end
    | . as $s
    | def distinct: length == (unique | length);
      def reconcile:
        $s.confirmed as $confirmed
        | if ($s.now | number_id | not) or ($s.attempts | type) != "array"
            or ($confirmed.members | type) != "array" or ($confirmed.protection.queue | word | not)
            or ([$s.attempts[] | [.pr, .startedAt]] | distinct | not)
          then error("invalid landing attempts or confirmed scope") else . end
        | [$s.attempts[] | . as $attempt
          | [$confirmed.members[] | select(.pr == $attempt.pr)] as $members
          | if ($members | length) != 1 or (.startedAt | number_id | not)
              or .startedAt > $s.now
            then error("attempt does not identify a confirmed pull request and start time") else . end
          | $members[0] as $member
          | def observed($at): ($at | number_id) and $at >= .startedAt and $at <= .observedAt;
            def bound: .sha == $member.sha and .queue == $confirmed.protection.queue
              and (.observedAt | number_id) and .observedAt >= .startedAt and .observedAt <= $s.now;
          (if bound and (.admission.id | word) and observed(.admission.at)
            then .admission.at else null end) as $admitted
          | {pr, sha: $member.sha, startedAt, observedAt, acceptedAt: $member.verdict.at,
             admittedAt: $admitted, terminalAt: null, outcome: "unknown", recheck: false, queueSeconds: null}
          | if ($attempt | bound | not) then .
            elif ($attempt.merge.oid | sha) and ($attempt | observed(.merge.at))
              and ($admitted == null or $attempt.merge.at >= $admitted) and $attempt.active == false
            then .outcome = "merged" | .terminalAt = $attempt.merge.at | .merge = $attempt.merge.oid
            elif $admitted != null and $attempt.active == false and ($attempt.removal.id | word)
              and ($attempt | observed(.removal.at)) and $attempt.removal.at >= $admitted
            then .outcome = "ejected" | .terminalAt = $attempt.removal.at
            elif $admitted != null and $attempt.active == true and $attempt.removal == null and $attempt.merge == null
            then .outcome = "queued"
            elif $admitted == null and $attempt.admission == null and $attempt.active == false
              and ($attempt.refusal | word) and $attempt.merge == null and $attempt.removal == null
            then .outcome = "refused" | .reason = $attempt.refusal
            else . end
          ] as $records
        | [$records[] | . as $record
          | ($confirmed.members[] | select(.pr == $record.pr)) as $member
          | if any($records[];
              . as $lower | .outcome == "ejected" and .pr != $record.pr
              and $lower.terminalAt >= $record.startedAt
              and any($member.stack.layers[]?; .pr == $lower.pr)
              and ($record.outcome == "unknown"
                or ($record.outcome == "queued" and $record.observedAt <= $lower.terminalAt)))
            then .recheck = true | .outcome = "unknown" | .terminalAt = null else . end
          | .queueSeconds = (if .admittedAt == null then null
              elif .terminalAt != null then .terminalAt - .admittedAt
              elif .outcome == "queued" then $s.now - .admittedAt
              else null end)];
      def valid_member:
        (.issue | number_id) and (.pr | number_id) and (.node | word)
        and (.issue as $issue | .branch | word and startswith("ai/\($issue)-"))
        and (.base | word) and (.sha | sha)
        and (.verdict.id | word) and (.verdict.at | number_id) and .verdict.sha == .sha
        and has("stack");
      def eligible: .eligible == true and .requirementsMet == true;
      def valid_target:
        (.host | matches("\\A[a-z0-9][a-z0-9.-]*(:[0-9]+)?\\z"))
        and (.repo | matches("\\A[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+\\z"))
        and (.repoId | number_id) and (.trunk | word);
      if $mode == "proof" then . + {action: "proof", proof: {target: (.target | valid_target),
        eligible: [.members[]? | select(try (valid_member and eligible) catch false) | .issue]}}
      elif $mode == "reconcile" then {action: "reconciled", scope: $s.confirmed, records: reconcile}
      else {target, protection, tip, members: (.members | map(identity))} as $scope
    | def manual($reason): {action: "manual", scope: $scope, reason: $reason};
      def layer: {issue, pr, branch, sha, base};
      def stack_bound:
        . as $member | .stack as $binding
        | $binding.action == "bound" and $binding.issue == .issue
          and $binding.repoId == $s.target.repoId and $binding.trunk == $s.target.trunk
          and $binding.forgeRepository == ($s.target.host + "/" + $s.target.repo)
          and ($binding.stack.id | number_id) and ($binding.stack.number | number_id)
          and ($binding.layers | type) == "array" and ($binding.layers[-1] | layer) == ($member | layer)
          and ([$scope.members[] | select(.stack.stack == $binding.stack) | layer]
            [:($binding.layers | length)]) == ($binding.layers | map(layer))
          and all(range(0; $binding.layers | length);
            . as $i | $binding.layers[$i].base ==
              (if $i == 0 then $s.target.trunk else $binding.layers[$i - 1].branch end));
      if ($s.target | valid_target | not)
        or ($s.tip | sha | not) or ($scope.members | length) == 0
        or any($s.members[]; valid_member | not)
        or ($scope.members | map(.pr)) != $s.requests
        or any([$scope.members | map(.pr), map(.issue), map(.node), map(.branch)][]; distinct | not)
      then manual("incomplete or ambiguous landing scope or acceptance")
      elif any($scope.members[]; .stack == null and .base != $s.target.trunk)
      then manual("independent PR does not target trunk")
      elif any($scope.members[]; .stack != null and (stack_bound | not))
      then manual("unverified native binding or unconfirmed lower layer")
      elif ($s.protection.queue | word | not) or ($s.protection.required | type) != "array"
        or ($s.protection.required | length) == 0
        or $s.candidate != {tip: $s.tip, protected: true}
      then manual("queue or combined candidate protections are unverified")
      elif $mode == "preview" then
        if any($s.members[]; eligible | not)
        then manual("a pull request is ineligible or has an unmet requirement")
        else {action: "confirm", scope: $scope} end
      elif ($scope | del(.tip)) != ($s.confirmed | del(.tip, .destination, .selection))
        or ($s.confirmed.tip | sha | not)
        or ($s.tip != $s.confirmed.tip and $s.advancedFrom != $s.confirmed.tip)
      then manual("landing scope changed; confirm again")
      else
        ([$s.members[] | select(.pr == $s.pr)] | first) as $member
        | if $member | eligible | not
          then manual("pull request is ineligible or has an unmet requirement")
          elif $member.stack != null then manual("native stack guards are unavailable")
          elif $s.clear != true or ($s.attempts | type) != "array" or ($s.now | number_id | not)
            or (reconcile | any(.[]; .pr == $member.pr
              and (.startedAt >= $s.now or (.outcome | IN("ejected", "refused") | not))))
            or (any($s.attempts[]; .pr == $member.pr) and $s.retry != true)
          then manual("reconcile this pull request before submitting")
          else {action: "enqueue", scope: ($scope + ($s.confirmed | {destination, selection})),
                member: ($member | identity), startedAt: $s.now}
          end
      end end') || exit $?
  manual_landing() {
    printf '%s\n' "$plan" | jq -c --arg reason "$1" '{action: "manual", scope, reason:$reason}'
  }
  landing_identity() {
    printf '%s\n%s\n' "$plan" "$target_proof" | jq -se '
      .[0].scope.target as $target | .[1] |
      .provider == "github" and .host == $target.host and .repository == $target.repo
      and .id == $target.repoId and (.remote | strings | length > 0)' >/dev/null
  }
  case $(printf '%s\n' "$plan" | jq -r '.action') in
    confirm)
      qualified=$(printf '%s\n' "$plan" | jq -r '.scope.target | .host + "/" + .repo')
      if forge_context github "$qualified" "" && landing_identity; then
        printf '%s\n' "$plan" | jq -c --argjson proof "$target_proof" --arg selection "$target_arg" '
          .scope += {destination:$proof, selection:$selection}'
      else
        manual_landing "GitHub landing destination could not be verified"
      fi
      exit $? ;;
    enqueue) ;;
    *) printf '%s\n' "$plan"; exit 0 ;;
  esac

  forge_resolver=$(dirname "$0")/resolve-config.sh
  capability=github forge_remote=
  target_arg=$(printf '%s\n' "$plan" | jq -er '.scope.selection | strings | select(length > 0)') || {
    manual_landing "missing verified GitHub landing destination; preview and confirm again"; exit $?; }
  target_proof=$(printf '%s\n' "$plan" | jq -c '.scope.destination')
  if { [ -n "$requested_target" ] && [ "$requested_target" != "$target_arg" ]; } ||
    ! landing_identity || ! forge_resolve --expect "$target_proof" --implicit-write >/dev/null; then
    manual_landing "GitHub landing destination changed or could not be rechecked; confirm again"
    exit $?
  fi

  host=$(printf '%s\n' "$plan" | jq -er '.scope.target.host') || exit $?
  read_query='query($owner:String!,$repo:String!,$trunk:String!,$ref:String!,$pr:Int!) {
    repository(owner:$owner,name:$repo) {
      databaseId ref(qualifiedName:$ref) { target { oid } } mergeQueue(branch:$trunk) { id }
      pullRequest(number:$pr) {
        id state isDraft mergeable headRefName headRefOid baseRefName headRepository { databaseId }
        stack { id } mergeQueueEntry { id } autoMergeRequest { enabledAt }
      }
    }
  }'
  read_request=$(printf '%s\n' "$plan" | jq -c --arg query "$read_query" '
    .scope.target as $target | ($target.repo | split("/")) as $repo
    | {query: $query, variables: {owner: $repo[0], repo: $repo[1],
        trunk: $target.trunk, ref: ("refs/heads/" + $target.trunk), pr: .member.pr}}') || exit $?
  if ! fresh=$(printf '%s\n' "$read_request" | gh api --hostname "$host" --method POST graphql --input -) ||
     ! printf '%s\n%s\n' "$plan" "$fresh" | jq -se '
       .[0] as $plan | .[1] | (.errors // []) == [] and (.data.repository |
         .databaseId == $plan.scope.target.repoId and .ref.target.oid == $plan.scope.tip
         and .mergeQueue.id == $plan.scope.protection.queue and (.pullRequest |
           .id == $plan.member.node and .state == "OPEN" and .isDraft == false and .mergeable == "MERGEABLE"
           and .headRefName == $plan.member.branch
           and .headRefOid == $plan.member.sha and .baseRefName == $plan.scope.target.trunk
           and .headRepository.databaseId == $plan.scope.target.repoId
           and has("stack") and .stack == null and has("mergeQueueEntry") and .mergeQueueEntry == null
           and has("autoMergeRequest") and .autoMergeRequest == null))' >/dev/null; then
    printf '%s\n' "$plan" | jq -c '{action: "manual", scope, reason: "live GitHub identity, head, trunk or queue changed or is unreadable"}'
    exit $?
  fi

  mutation='mutation($input:EnqueuePullRequestInput!) {
    enqueuePullRequest(input:$input) {
      mergeQueueEntry { id enqueuedAt headCommit { oid } mergeQueue { id } pullRequest { id } }
    }
  }'
  request=$(printf '%s\n' "$plan" | jq -c --arg query "$mutation" '
    {query: $query, variables: {input: {pullRequestId: .member.node, expectedHeadOid: .member.sha}}}') || exit $?
  if ! forge_resolve --expect "$target_proof" --implicit-write >/dev/null; then
    manual_landing "GitHub landing destination changed before enqueue; confirm again"
    exit $?
  fi
  # gh can exit nonzero with a GraphQL error body. A transport failure proves no outcome.
  response=$(printf '%s\n' "$request" | gh api --hostname "$host" --method POST graphql --input -) || :
  printf '%s\n' "$response" | jq -Rsc --argjson plan "$plan" '
    (try fromjson catch null | if type == "object" then . else {} end) as $reply
    | $reply.data.enqueuePullRequest as $result | $result.mergeQueueEntry as $entry
    | (try ($entry.enqueuedAt | sub("\\.[0-9]+Z$"; "Z") | fromdateiso8601) catch null) as $at
    | {action: "submitted", member: $plan.member, queue: $plan.scope.protection.queue, startedAt: $plan.startedAt,
       outcome: "unknown", admission: null}
    | if ($reply.errors // []) == [] and ($entry.id | type) == "string"
        and ($entry.id | length) > 0 and $entry.headCommit.oid == .member.sha
        and $entry.pullRequest.id == .member.node and $entry.mergeQueue.id == $plan.scope.protection.queue
        and $at >= .startedAt
      then .outcome = "queued" | .admission = {id: $entry.id, at: $at}
      elif $result == null and ($reply.errors | type) == "array" and ($reply.errors | length) == 1
        and ($reply.errors[0] | .path == ["enqueuePullRequest"] and (.type | IN("UNPROCESSABLE", "FORBIDDEN"))
          and (.message | type) == "string" and (.message | length) > 0)
      then .outcome = "refused" | .reason = $reply.errors[0].message
      else . end'
  ;;

admit)
  [ "$#" -eq 0 ] || usage
  jq -sec '
    def word: type == "string" and length > 0;
    def count: type == "number" and . >= 0 and floor == .;
    def words: type == "array" and all(.[]; word);
    def slots: .slots | if . == null then 1 else . end;
    def row: type == "object" and (.ref | word) and (.mutex == null or (.mutex | words))
      and (slots | IN(1, 2));
    def occupied: .state | IN("starting", "live", "unresolved");
    def unique_refs: (map(.ref) | unique | length) == length;
    def valid:
      type == "object" and has("scope") and (.scope == null or (.scope | words))
      and (.cap | count) and (.concurrency | count and . > 0)
      and ((.mode // "fixed") | IN("fixed", "adaptive"))
      and (.mode != "adaptive" or (.now | count))
      and (.stopped == null or (.stopped | word))
      and (.candidates | type == "array" and unique_refs and all(.[];
        row and (.wait == null or (.wait | (.reason | word) and (.until | word)))))
      and (.attempts | type == "array" and all(.[];
        row and (.state | IN("starting", "live", "unresolved", "ended", "noStart"))
        and (.priorDrain == null or (.priorDrain == true and occupied)))
        and (map(select(occupied)) | unique_refs));
    def waiting($reason; $until): {reason: $reason, until: $until};
    def mutex_with($candidate):
      any(.mutex[]?; . as $group | ($candidate.mutex // []) | index($group) != null);
    def amount: type == "number" and . >= 0;
    def need($key): (.needs | objects | .[$key] | select(amount)) // null;
    def pool($key): (.pools | objects | .[$key] | select(word)) // null;
    def pressure($run; $pending; $occupied):
      ($run.now + 15) as $wake
      | if $run.reconciled != true then
          waiting("occupancy unconfirmed"; "reconcile starts and leases") + {wakeAt: $wake}
        else
          . as $row
          | [("cpu", "memory", "disk", "provider") as $key
             | ($row | need($key)) as $need | select($need != 0)
             | ($row | pool($key)) as $pool
             | [$pending[] | select($pool == null or (pool($key) // $pool) == $pool)
                | need($key)] as $peer
             | ($run.telemetry | objects | .[$key] | objects
                | if $pool then .[$pool] | objects else . end
                | select((.available | amount) and (.observedAt | count) and (.expiresAt | count)
                  and .observedAt <= $run.now and $run.now < .expiresAt)) // null
             | if . and (.available == 0 or ($need != null and $need + ($peer | add // 0) > .available))
               then {blocked: $key, retryAt}
               elif $need == null or . == null or ($peer | index(null)) != null
               then {unknown: $key} else empty end] as $limits
          | [$limits[].blocked // empty] as $blocked
          | [$limits[].unknown // empty] as $unknown
          | if $blocked != [] then
              waiting("insufficient " + ($blocked | join(", ")); "capacity release, refresh or reset")
              + {wakeAt: ([$wake, ($limits[].retryAt | select(count and . > $run.now))] | min)}
            elif $unknown != [] and ($occupied > 0 or slots > 1) then
              waiting(($unknown | join(", ")) + " capacity unknown"; "fresh evidence or idle")
              + {wakeAt: $wake}
            else null end
        end;
    if length != 1 or (.[0] | valid | not) then error("invalid admission snapshot") else .[0] end
    | . as $run
    | [.attempts[] | select(occupied)] as $active
    | ([$active[] | slots] | add // 0) as $occupied
    | [$active[] | select(.state != "live")] as $pending
    | ([.attempts[] | select(.state != "noStart" and .priorDrain != true)] | length) as $reserved
    | (.stopped // (first(.attempts[] | select(.state == "noStart") | "launch failed for \(.ref)") // null)) as $stop
    | [.candidates[] | . as $candidate
      | (first($active[] | select(.ref == $candidate.ref)) // null) as $owner
      | (first($active[] | select(mutex_with($candidate))) // null) as $mutex
      | {ref, slots: slots, wait: (
        if $run.scope != null and ($run.scope | index($candidate.ref)) == null
        then waiting("outside this drain"; "a new authorized drain")
        elif $owner then waiting("worker already owns \($owner.ref)"; "worker completion and retry checks")
        elif .wait then .wait
        elif $run.scope != null and any($run.attempts[]; .ref == $candidate.ref and .state == "ended")
        then waiting("already attempted in this drain"; "a new authorized drain")
        elif $stop then waiting($stop; "reconciliation and a new drain")
        elif $reserved >= $run.cap then waiting("launch cap"; "a new drain")
        elif $mutex then waiting("mutex with \($mutex.ref)"; "that worker releases the slot")
        elif slots > $run.concurrency then waiting("worker group exceeds concurrency"; "a higher ceiling")
        elif $occupied + slots > $run.concurrency then
          if slots == 1 then waiting("all worker slots occupied"; "any worker releases a slot")
          else waiting("worker group needs \(slots) slots"; "more slots become free") end
        elif $run.mode == "adaptive" then pressure($run; $pending; $occupied)
        else null end)}] as $queue
    | (first($queue[] | select(.wait == null)) // null) as $start
    | ([$queue[] | .wait.wakeAt // empty] | min) as $wake
    | {start: $start.ref, waiting: [$queue[] | select(.wait != null) | {ref} + (.wait | del(.wakeAt))],
       action: (if $start then "start" elif $occupied > 0 or $wake != null then "wait" else "finish" end)}
      + (if $run.mode == "adaptive" then {slots: $start.slots, wakeAt: $wake}
         else {} end)
  '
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

issue-range)
  [ $# -ge 3 ] || usage
  name=$1 tracker=$2 n=$3 since=${4-} dir=${5-}
# issue-range:begin
# Run as ONE command. $name is the shared branch; $tracker the resolved tracker; $n the issue
# as its commits reference it: the number (github, gitlab), the key (linear), the issue file's
# repo-relative path (local); $dir the store's repo-relative directory under tracker: local,
# empty otherwise; $since the head the previous verdict named, empty for the issue's whole
# range. Prints the range oldest first: its last line is the issue head, nothing is no range.
reference
tip=$(git rev-parse -q --verify "refs/remotes/origin/$name") || { echo "stop: no origin/$name" >&2; exit 1; }
commits=$(git rev-list --reverse -F --grep="${alt:-$line}" "${since:+$since..}$tip") || { echo "stop: cannot list origin/$name" >&2; exit 1; }
for c in $commits; do
  bound "$c"
  case $? in 0) ;; 1) continue ;; *) echo "stop: cannot read $c" >&2; exit 1 ;; esac  # 1: not in the footer
  if [ "$tracker" = local ]; then                  # touches nothing outside the store: a transition
    git diff-tree --quiet --no-commit-id -r "$c" -- ":(top)" ":(top,exclude,literal)$dir/" >/dev/null
    case $? in 0) continue ;; 1) ;; *) echo "stop: cannot read $c" >&2; exit 1 ;; esac
  fi
  echo "$c"
done
# issue-range:end
  ;;

keep-pending | restore-pending)
  case $verb:$# in keep-pending:2 | restore-pending:1) ;; *) usage ;; esac
  case $1 in '' | . | .. | *[!A-Za-z0-9._-]*) usage ;; esac
  pending_ref="refs/tituskirch-skills/pending/$1"
  git check-ref-format "$pending_ref" || usage
  pending=$(git rev-parse --verify --quiet "$pending_ref")
  case $? in 0 | 1) ;; *) exit 1 ;; esac
  loose=$(git status --porcelain --untracked-files=all) || exit 1
  if [ "$verb" = restore-pending ]; then
    [ -n "$pending" ] || exit 0
    [ -z "$loose" ] || { echo "stop: restore requires a clean tree" >&2; exit 1; }
    git stash apply --index "$pending" || { echo "stop: snapshot remains at $pending_ref" >&2; exit 1; }
    git update-ref -d "$pending_ref" "$pending" || exit 1
    exit 0
  fi
  case $2 in '' | *[!A-Za-z0-9._-]*) usage ;; esac
  [ -z "$pending" ] || { echo "stop: $pending_ref already holds edits" >&2; exit 1; }
  [ -n "$loose" ] || exit 0
  message="tituskirch-skills pending $1 $2"
  git stash push --include-untracked --message "$message" || exit 1
  # The stash stack is shared with linked trees. Find this snapshot by its run, not by position.
  stashes=$(git stash list --format='%H%x09%gs') || exit 1
  pending=$(printf '%s\n' "$stashes" | awk -F '\t' -v suffix=": $message" '
    substr($2, length($2) - length(suffix) + 1) == suffix { print $1; exit }')
  [ -n "$pending" ] || { echo "stop: cannot find stash for $message" >&2; exit 1; }
  printf 'create %s %s\n' "$pending_ref" "$pending" | git update-ref --stdin || {
    echo "stop: edits remain in stash $pending ($message)" >&2; exit 1;
  }
  echo "kept pending edits at $pending_ref ($pending)"
  loose=$(git status --porcelain --untracked-files=all) || exit 1
  [ -z "$loose" ] || { echo "stop: the tree still has edits" >&2; exit 1; }
  ;;

keep-work)
  [ $# -ge 4 ] || usage
  name=$1 ref=$2 tracker=$3 n=$4 dir=${5-}
# keep-work:begin
# Run as ONE command. $name is the shared branch, $ref this issue's path-safe ref (as the issue
# lock spells it), $tracker, $n and $dir as issue-range takes them — under tracker: local with
# the store lock already held.
# Every `stop:` exits 1 before the branch has moved.
kept="ai/kept/$ref"
reference
# Only commits reach the kept ref: an edit outside one would stay behind in this tree.
loose=$(git status --porcelain --untracked-files=all) || { echo "stop: cannot read the tree"; exit 1; }
[ -z "$loose" ] || { echo "stop: uncommitted changes in the tree:"; printf '%s\n' "$loose"; exit 1; }
base=$(git merge-base HEAD "origin/$name") || { echo "stop: no fork point with origin/$name"; exit 1; }
range=$(git rev-list --reverse "$base..HEAD") || { echo "stop: cannot list $base..HEAD"; exit 1; }
merges=$(git rev-list --min-parents=2 "$base..HEAD") || { echo "stop: cannot list $base..HEAD"; exit 1; }
[ -z "$merges" ] || { echo "stop: a merge commit in the range:" $merges; exit 1; }
store=
for c in $range; do                                  # store, work, mixed or foreign, oldest first
  if [ "$tracker" = local ]; then
    # git's own literal pathspec match, never a parse of its display: a name git quotes
    # (`tâches/…`, a quote in it) has no prefix left to compare. 0 untouched · 1 touched.
    git diff-tree --quiet --no-commit-id -r "$c" -- ":(top,literal)$dir/" >/dev/null
    case $? in 0) in= ;; 1) in=1 ;; *) echo "stop: cannot read $c"; exit 1 ;; esac
    git diff-tree --quiet --no-commit-id -r "$c" -- ":(top)" ":(top,exclude,literal)$dir/" >/dev/null
    case $? in 0) out= ;; 1) out=1 ;; *) echo "stop: cannot read $c"; exit 1 ;; esac
    [ -z "$in" ] || [ -z "$out" ] || { echo "stop: $c touches the store and other paths"; exit 1; }
    [ -z "$in" ] || { store="$store $c"; continue; }
  fi
  bound "$c"
  case $? in 0) ;; 1) echo "stop: $c is not this issue's"; exit 1 ;; *) echo "stop: cannot read $c"; exit 1 ;; esac
done
if git rev-parse -q --verify "refs/heads/$kept" >/dev/null; then   # kept by an earlier stop
  extra=$(git cherry HEAD "$kept") || { echo "stop: cannot compare $kept with HEAD"; exit 1; }
  if printf '%s\n' "$extra" | grep -q '^+'; then echo "stop: $kept holds commits HEAD lacks"; exit 1; fi
  git branch -f "$kept" HEAD || { echo "stop: cannot move $kept"; exit 1; }
else
  git branch "$kept" HEAD || { echo "stop: cannot create $kept"; exit 1; }
fi
[ "$(git rev-parse -q --verify "refs/heads/$kept")" = "$(git rev-parse HEAD)" ] \
  || { echo "stop: $kept does not hold HEAD"; exit 1; }
# The local branch alone, back to the fork point. Not `reset --keep`, which writes over an ignored
# file the base tracks.
on=$(git symbolic-ref -q --short HEAD)
git checkout -q --no-overwrite-ignore ${on:+-B "$on"} "$base" || { echo "stop: the reset was refused"; exit 1; }
for c in $store; do                                  # the tracker's state back on <name>, in order
  git cherry-pick "$c" >/dev/null 2>&1 || {
    git cherry-pick --abort 2>/dev/null; git reset -q --keep "$kept"
    echo "stop: replaying $c failed; $name is back at $kept"; exit 1
  }
done
echo "kept $kept at $(git rev-parse "$kept"); $name at $(git rev-parse HEAD)"
# keep-work:end
  ;;

rounds)
  [ -n "${2-}" ] || usage
  case $1 in github | gitlab) ;; *) usage ;; esac
  config
  tracker_context "$1" || exit 1
  review_label
  # Captured first: a failed request prints its error body on stdout, which must not count as 0.
  if [ "$1" = github ]; then
    events=$(gh api "repos/$repo/issues/$2/timeline" --paginate --hostname "$host") || exit 1
  else
    events=$(gitlab_rows "$api/issues/$2/resource_label_events?per_page=100" "$host") || exit 1
  fi
  count=$(printf '%s' "$events" | jq -s --arg l "$review" --arg on "$1" '
    if length == 0 or any(type != "array") then error("no event list") else add end
    | map(select(if $on == "github"
        then .event == "labeled" and (.label.name | test("\\A\\Q\($l | split("\\E") | join("\\E\\\\E\\Q"))\\E\\z"; "i"))
        else .action == "add" and .label.name == $l end)) | length') || exit 1
  printf '%s\n' "$count"
  ;;

notes)
  [ $# -eq 1 ] && [ -n "$1" ] || usage
  config
  tracker_context gitlab || exit 1
  notes=$(gitlab_rows "$api/issues/$1/notes?per_page=100" "$host") ||
    { echo "work-loop: the notes could not be read to the last page" >&2; exit 1; }
  printf '%s\n' "$notes" | jq -c 'map({id, body, system, internal, created_at, updated_at,
    author: (.author | if . == null then null else {id, username} end)})'
  ;;

open-issues)
  [ $# -eq 0 ] || usage
  config
  tracker_context gitlab || exit 1
  issues=$(gitlab_rows "$api/issues?state=opened&per_page=100" "$host") ||
    { echo "work-loop: the open issues could not be read to the last page" >&2; exit 1; }
  printf '%s\n' "$issues" | jq -c 'map({id, iid, title, description, web_url})'
  ;;

limits)
  config
  limits=$(printf '%s' "$resolved" | jq -r '
    (if (.work | type) == "object" then .work.review else null end // {})
    | .maxRounds as $max | .hardCap as $cap
    | if $max != null and $cap != null and $cap < $max
      then "rejected: work.review.hardCap \($cap) is below work.review.maxRounds \($max)"
      else "\($max // "-") \(if $cap == null then "-" else [6, $cap] | min end)" end') || exit 1
  case $limits in rejected*) printf '%s\n' "$limits" >&2; exit 3 ;; esac
  printf '%s\n' "$limits"
  ;;

full-gate)
  station=${1-} run= ref= branch= tree_run= launcher= resolved=false
  case $station in
    status) [ "$#" -eq 1 ] || usage; shift; config --get fullGate ;;
    run)
      [ "$#" -ge 3 ] && [ "$2" = -- ] && [ -n "${TITUSKIRCH_FULL_GATE_RUN-}" ] || usage
      shift 2 ;;
    implement | review)
      [ "$#" -ge 5 ] || usage
      run=$2 ref=$3; shift 3
      tree_run=$run
      case $station:$1 in
        review:--branch) [ "$#" -ge 4 ] || usage; branch=$2; shift 2 ;;
        implement:--tree-run) [ "$#" -ge 4 ] || usage; tree_run=$2; shift 2 ;;
      esac
      if [ "$1" = --launcher ]; then launcher=yes; shift; fi
      [ "${1-}" = -- ] && [ "$#" -ge 2 ] || usage
      shift
      config --get fullGate
      if [ -n "$branch$launcher" ] && { [ "$resolved" = '{}' ] || [ "$resolved" = false ]; }; then
        echo "full-gate: --branch and --launcher require configured capacity" >&2
        exit 2
      fi ;;
    *) usage ;;
  esac
  exec python3 - "$0" "$station" "$run" "$ref" "$branch" "$tree_run" "$launcher" "$resolved" "$@" 3<&0 <<'PY_GATE'
from contextlib import contextmanager, nullcontext
from datetime import datetime, timezone
import fcntl
import json
import os
from pathlib import Path
import signal
import stat
import subprocess
import sys
import time

entry, station, run, ref, branch, tree_run, launcher, raw, *command = sys.argv[1:]
lock = Path(entry).with_name("worklock.sh")
policy = json.loads(raw)
reserved = b'"reserved"\n'
run_context = "TITUSKIRCH_FULL_GATE_RUN"
began = time.monotonic()
deadline = began + policy["wait"] if policy else float("inf")
last_beat = float("-inf")
gate = "gate:" + branch if branch else None
held = False


class Deferred(Exception):
    pass


def cancelled(signum, frame):
    raise Deferred("cancelled")


for sig in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
    signal.signal(sig, cancelled)


def say(message):
    print(message, file=sys.stderr, flush=True)


def utc():
    return datetime.now(timezone.utc).isoformat(timespec="microseconds").replace("+00:00", "Z")


@contextmanager
def phase(name):
    start = utc()
    try:
        yield
    finally:
        say(f"Verification phase {run} {station} {name} {start} {utc()}")


# region dispatch
checker = os.environ.get("TITUSKIRCH_RUNTIME_CHECKER")


def validated_checker():
    with open(checker, "rb") as source:
        checksum = subprocess.check_output(["cksum"], stdin=source, text=True).strip()
    if checksum != os.environ["TITUSKIRCH_RUNTIME_CHECKER_SUM"]:
        raise RuntimeError("the validated dependency checker changed")
    return ["sh", checker, str(Path(checker).parent.parent)]


def recheck_runtime():
    if checker and subprocess.run(
        validated_checker() + ["--recheck", os.environ["TITUSKIRCH_RUNTIME_BINDINGS"]],
        stdout=subprocess.DEVNULL, check=False
    ).returncode != 0:
        raise RuntimeError("the validated runtime failed recheck before the gate")


# endregion dispatch


def worklock(verb, name, owner=run):
    entry = ["sh", lock]
    # region dispatch
    if checker:
        entry = validated_checker() + ["--shared-helper", "worklock"]
    # endregion dispatch
    return subprocess.run(entry + [verb, name, owner, ref],
                          stdout=subprocess.DEVNULL, check=False).returncode


def heartbeat(force=False):
    global last_beat
    now = time.monotonic()
    if force or now - last_beat >= 5:
        names = [f"{station}:{ref}"]
        if station == "implement":
            if worklock("heartbeat", "tree", tree_run) != 0:
                raise RuntimeError("tree heartbeat failed")
        if held:
            names.append(gate)
        if any(worklock("heartbeat", name) != 0 for name in names):
            raise RuntimeError("gate or issue heartbeat failed")
        last_beat = now


def wait():
    left = deadline - time.monotonic()
    if left <= 0:
        raise Deferred("admission deadline expired")
    heartbeat()
    time.sleep(min(0.25, left))


@contextmanager
def exclusive(file):
    fcntl.flock(file, fcntl.LOCK_EX)
    try:
        yield
    finally:
        fcntl.flock(file, fcntl.LOCK_UN)


def live(root, kind):
    paths = []
    for path in sorted(root.glob(kind + "-*")):
        with path.open("r") as fd:
            try:
                fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                paths.append(path)
            else:
                path.unlink()
    return paths


def capacity_root():
    root = Path(os.environ.get("XDG_RUNTIME_DIR") or "/tmp") / f"tituskirch-full-gate-{os.getuid()}"
    root.mkdir(mode=0o700, exist_ok=True)
    metadata = root.lstat()
    if not stat.S_ISDIR(metadata.st_mode) or metadata.st_uid != os.getuid() or metadata.st_mode & 0o077:
        raise RuntimeError("capacity directory must be private and owned by the operator")
    return root


def host_pressure():
    high = False
    try:
        for resource, threshold in (("cpu", 20), ("memory", 5)):
            lines = (Path("/proc/pressure") / resource).read_text().splitlines()
            some = next(line.split() for line in lines if line.startswith("some "))
            avg10 = next(float(field[6:]) for field in some if field.startswith("avg10="))
            if not 0 <= avg10 <= 100:
                return "telemetry-unavailable"
            high |= avg10 >= threshold
    except (OSError, StopIteration, ValueError):
        return "telemetry-unavailable"
    return "pressured" if high else "normal"


def admission(root):
    if not policy:
        return None, "disabled"
    slots = policy["slots"]
    if not policy.get("pressure"):
        return slots, "fixed"

    reading = host_pressure()
    state = root / "pressure"
    try:
        ceiling, healthy_since = json.loads(state.read_text())
        if type(ceiling) is not int or ceiling < 1:
            raise ValueError("invalid ceiling")
        if healthy_since is not None and type(healthy_since) not in (int, float):
            raise ValueError("invalid recovery timestamp")
    except FileNotFoundError:
        ceiling, healthy_since = slots, None
    except (ValueError, TypeError):
        ceiling, healthy_since = 1, None
    previous = (ceiling, healthy_since)
    ceiling = min(ceiling, slots)
    if reading != "normal":
        ceiling, healthy_since = 1, None
    elif ceiling < slots:
        now = time.monotonic()
        if healthy_since is None or now < healthy_since:
            healthy_since = now
        elif now - healthy_since >= 5:
            ceiling += 1
            healthy_since = now
        if ceiling < slots:
            reading = "recovering"
    if ceiling == slots and reading == "normal":
        healthy_since = None
    current = (ceiling, healthy_since)
    if previous != current:
        pending = state.with_suffix(".tmp")
        pending.write_text(json.dumps(current))
        pending.replace(state)
    return ceiling, reading


def occupancy(queued, active, ceiling, pressure):
    counts = dict(queued=len(queued), reserved=0, executing=0, unknown=0,
                  ceiling=ceiling, pressure=pressure)
    for path in active:
        try:
            record = json.loads(path.read_bytes().split(b"\n", 1)[0])
            if record == "reserved":
                counts["reserved"] += 1
                continue
            pid, started = record
            process = Path(f"/proc/{pid}/stat").read_text().rsplit(")", 1)[1].split()
            if started is not None and process[19] == started and process[0] != "Z":
                counts["executing"] += 1
                continue
        except (OSError, ValueError, TypeError, IndexError):
            pass
        counts["unknown"] += 1
    counts["reason"] = (
        "disabled" if ceiling is None else "capacity" if len(active) >= ceiling
        else "fifo" if queued else "available"
    )
    return counts


# Measured admission. All shared updates hold queue, sampling never does.
import hashlib
import math
import re
import tempfile

measured = policy and policy.get("capacity") == "measured"
errors = (OSError, ValueError, TypeError, LookupError, ArithmeticError, RecursionError, AttributeError)


def digest(value):
    return hashlib.sha256(json.dumps(value).encode()).hexdigest()


def suite():
    try:
        common = subprocess.check_output(["git", "rev-parse", "--git-common-dir"], text=True).strip()
        repo = Path(common).stat()
        verify = subprocess.check_output(["sh", lock.with_name("resolve-config.sh"), "--get", "verify"])
        # No local process-tree estimate for work delegated to a daemon.
        if verify.strip() and not re.search(rb"\b(docker|podman|kubectl|ssh|nerdctl)\b", verify):
            return digest([repo.st_dev, repo.st_ino, verify.hex()])
    except (*errors, subprocess.SubprocessError):
        pass


def host():
    cpu = len(os.sched_getaffinity(0))
    info = {line.split()[0]: int(line.split()[1]) * 1024
            for line in Path("/proc/meminfo").read_text().splitlines()}
    total, free = info["MemTotal:"], info["MemAvailable:"]
    # Include every visible cgroup v2 ancestor, including a container root.
    base = Path("/sys/fs/cgroup")
    group = Path("/proc/self/cgroup").read_text().strip()
    if not group.startswith("0::/") or "\n" in group or ".." in group.split("/"):
        raise ValueError()
    path = base / group[4:]
    if not path.is_dir() or not (base / "cgroup.controllers").exists():
        raise ValueError()
    while True:
        try:
            quota, period = (path / "cpu.max").read_text().split()
            if quota != "max":
                cpu = min(cpu, int(quota) / int(period))
        except FileNotFoundError:
            pass
        try:
            limit = (path / "memory.max").read_text().strip()
        except FileNotFoundError:
            limit = "max"
        if limit != "max":
            total = min(total, int(limit))
            free = min(free, max(0, int(limit) - int((path / "memory.current").read_text())))
        if path == base:
            break
        path = path.parent
    if not (cpu > 0 and total > 0 and 0 <= free <= total):
        raise ValueError()
    return cpu, total, free


def idle_cpu(state, now):
    allowed = os.sched_getaffinity(0)
    idle = sum(int(line.split()[4]) for line in Path("/proc/stat").read_text().splitlines()
               if line.startswith("cpu") and line[3].isdigit() and int(line.split()[0][3:]) in allowed)
    last, ticks = state["cpu"]
    if idle <= 0 or last > now:
        raise ValueError()
    if now - last >= .2:
        state["cpu"] = [now, idle]
        state["idle"] = ((idle - ticks) / os.sysconf("SC_CLK_TCK") / (now - last)
                         if last and now - last <= 5 and idle >= ticks else None)
    return state["idle"]


def snapshot(pid):
    ticks = rss = 0
    todo, seen = [pid], set()
    while todo:
        current = todo.pop()
        if current in seen:
            continue
        seen.add(current)
        path = Path("/proc") / str(current)
        try:
            fields = (path / "stat").read_text().rsplit(")", 1)[1].split()
            ticks += sum(map(int, fields[11:15]))
            rss += int(fields[21])
            for task in (path / "task").iterdir():
                try:
                    todo.extend(map(int, (task / "children").read_text().split()))
                except (FileNotFoundError, ProcessLookupError):
                    pass
        except (FileNotFoundError, ProcessLookupError):
            if current == pid:
                raise
    return ticks / os.sysconf("SC_CLK_TCK"), rss * os.sysconf("SC_PAGE_SIZE")


def load_state(root, now):
    boot = digest(Path("/proc/sys/kernel/random/boot_id").read_text())
    empty = dict(version=1, boot=boot, updated=now, limit=1, since=0,
                 completed=0, trial=0, profiles={}, history=[], busy=0, cpu=[0, 0], idle=None)
    try:
        file = root / "measured"
        if file.stat().st_size > 262144:
            return empty
        state = json.loads(file.read_text())
        if (state.keys() == empty.keys() and state["version"] == 1 and state["boot"] == boot
                and 0 <= now - state["updated"] < 3600 and type(state["limit"]) is int
                and state["limit"] > 0 and 0 <= state["since"] <= now
                and 0 <= state["trial"] <= now and 0 <= state["busy"] <= now
                and type(state["completed"]) is int and state["completed"] >= 0
                and isinstance(state["profiles"], dict) and len(state["profiles"]) <= 64
                and all(len(rows) <= 6 for rows in state["profiles"].values())
                and isinstance(state["history"], list) and len(state["history"]) <= 48
                and all(len(r) == 4 and type(r[0]) is str and type(r[1]) is int and r[1] > 0
                        and 0 < r[2] < 86400 and r[3] in (0, 1) for r in state["history"])
                and all(len(row) == 6 and all(math.isfinite(x) and x >= 0 for x in row[:-1])
                        and type(row[5]) is int for rows in state["profiles"].values()
                        for row in rows)):
            return state
    except errors:
        pass
    return empty


def save_state(root, state, now):
    state["updated"] = now
    dest = root / "measured"
    try:
        with tempfile.NamedTemporaryFile(dir=root, delete=False, mode="w") as f:
            json.dump(state, f, allow_nan=False)
        os.replace(f.name, dest)
    except errors:
        dest.unlink(missing_ok=True)
        if "f" in locals():
            Path(f.name).unlink(missing_ok=True)
        raise


def need(state, key, now):
    rows = state["profiles"].get(key, [])
    rows = [r for r in rows if 0 <= now - r[0] < 3600]
    if not any(r[5] == 0 for r in rows):
        return
    high = max(r[2] for r in rows)
    peak = max(r[3] for r in rows)
    if math.isfinite(high) and high >= 1 and peak > 0:
        return [high, peak]


def feedback(state, key, level, now, sample):
    # Bound history by successes. A failed attempt can only raise the estimate.
    profiles = state["profiles"]
    rows = profiles.pop(key, [])
    if sample[-1]:
        for row in rows:
            sample[1:3] = map(max, sample[1:3], row[2:4])
        rows = [r for r in rows if not r[5]]
    elif sum(not r[5] for r in rows) >= 5:
        rows.pop(next(i for i, r in enumerate(rows) if not r[5]))
        if rows and rows[0][5]:
            rows.pop(0)
    profiles[key] = rows + [[now, *sample]]
    if len(profiles) > 64:
        del profiles[next(iter(profiles))]

    # Count completions over non-overlapping elapsed intervals, including
    # waiting and failed work. Never count an overlapping second twice.
    elapsed = max(.001, now - (state["busy"] or now))
    state["busy"] = now
    history = state["history"]
    history.append([key, level, elapsed, int(sample[-1] == 0)])
    del history[:-48]
    if sample[-1]:
        state.update(limit=1, completed=0, trial=0, since=0)
        return
    if state["limit"] != level:
        return
    state["completed"] += 1

    def rate(rows):
        return 3600 * sum(r[3] for r in rows) / sum(r[2] for r in rows)
    if not state["trial"]:
        if level > 1:
            same = [r for r in history if r[1] == level and r[0] == key]
            if len(same) >= 6 and rate(same[-3:]) < .90 * rate(same[-6:-3]):
                state.update(limit=level - 1, completed=0, since=0)
        return
    # Compare identical suite mixes only. An inconclusive trial expires.
    old = [r for r in history if r[1] == level - 1][-4:]
    new = [r for r in history if r[1] == level][-min(4, state["completed"]):]
    n = min(len(old), len(new))
    if n >= 2 and sorted(r[0] for r in old[-n:]) == sorted(r[0] for r in new[-n:]):
        if rate(new[-n:]) > rate(old[-n:]) * 1.02:
            state["trial"] = 0
            return
    elif state["completed"] < 4:
        return
    state.update(limit=level - 1, trial=0, completed=0, since=0)


def supervise(child, reservation):
    started = previous = time.monotonic()
    ticks = high = peak = 0
    try:
        key, level = reservation
        while True:
            used, rss = snapshot(child.pid)
            now = time.monotonic()
            if now - previous >= .1:
                high = max(high, (used - ticks) / (now - previous))
                previous, ticks = now, used
            peak = max(peak, rss)
            try:
                code = child.wait(timeout=.25)
                break
            except subprocess.TimeoutExpired:
                continue
        duration = time.monotonic() - started
        sample = [used / duration, max(1, high), peak, duration, code]
        if not peak or not high:
            sample = None
    except errors:
        code = child.wait()
        sample = None
    try:
        root = capacity_root()
        with (root / "queue").open("a") as guard, exclusive(guard):
            now = time.monotonic()
            state = load_state(root, now)
            if sample and key:
                feedback(state, key, level, now, sample)
            else:
                state["profiles"].pop(key, None)
                state.update(limit=1, completed=0, trial=0, since=0)
            save_state(root, state, now)
    except (*errors, RuntimeError):
        say("full-gate: sample unavailable")
    return code


def decide(state, now, counts, machine, key, active, commit, idle=None):
    cpu, total, free = machine
    limit = min(state["limit"], policy.get("slots", state["limit"]))
    request = need(state, key, now)
    healthy = counts["pressure"] == "normal" and cpu > 0
    low = total and free < total * .1
    bound = min(policy.get("slots", max(1, int(cpu))), max(1, int(cpu)))
    # Reserve the peak even before a child becomes visible. Never backfill.
    available = [cpu, free - total * .1]
    for charge in active:
        if charge:
            available = [a - b for a, b in zip(available, charge)]
    if idle is not None:
        available[0] = min(available[0], idle)
    reason = "available"
    if counts["unknown"]:
        reason = "unknown"
    elif low:
        reason = "low-memory"
    elif not healthy or (not request and counts.get("queued", 1)) or not all(active):
        reason = "fallback"
    elif active and request and any(a < b for a, b in zip(available, request)):
        reason = "headroom"
    if reason != "available":
        limit = max(1, min(limit, len(active))) if reason == "headroom" else 1
        state.update(since=0, completed=0, trial=0)
    else:
        limit = min(limit, bound)
        if not state["since"] or now - state["updated"] > 5:
            state["since"] = now
        if (commit and len(active) == limit and limit < bound and not state["trial"]
                and idle is not None and now - state["since"] >= 10 and state["completed"]):
            limit += 1
            state.update(trial=now, since=now, completed=0)
            reason = "trial"
    counts.update(change="lower" if limit < state["limit"] else "raise" if limit > state["limit"] else "hold")
    state["limit"] = limit
    if reason in ("low-memory", "unknown"):
        limit = 0
    elif len(active) >= limit and reason == "available":
        reason = "capacity"
    counts.update(reason=reason, ceiling=limit, slots=policy.get("slots"),
                  active=len(active), need=request, learned=bool(request),
                  headroom=available, idle=max(0, bound - len(active)) if len(active) >= limit else 0)


def assess(root, queue, used, commit=False):
    if not measured:
        return occupancy(queue, used, *admission(root)), None
    counts = occupancy(queue, used, 1, host_pressure())
    now = time.monotonic()
    machine = (0, 0, 0)
    try:
        machine = host()
        state = load_state(root, now)
        raw_key = queue[0].read_text() if queue else None
        key = digest([raw_key, *machine[:2]]) if raw_key else None
        charges = []
        for path in used:
            try:
                charges.append(json.loads(path.read_bytes().splitlines()[2])[2])
            except errors:
                charges.append(None)
        if commit and not used:
            state["busy"] = max(began, state["busy"])
        idle = idle_cpu(state, now)
        if used and idle is None:
            counts["pressure"] = "telemetry-unavailable"
        decide(state, now, counts, machine, key, charges, commit, idle)
        if commit:
            save_state(root, state, now)
        return counts, [key, counts["ceiling"], counts["need"]]
    except errors:
        counts["pressure"] = "telemetry-unavailable"
        if commit:
            try:
                (root / "measured").unlink(missing_ok=True)
            except OSError:
                pass
        decide(dict(limit=1, profiles={}), now, counts, machine, None, [None] * len(used), False)
        return counts, [None, 1, None]


def status():
    root = capacity_root()
    with (root / "queue").open("a") as guard, exclusive(guard):
        counts, _ = assess(root, live(root, "wait"), live(root, "active"))
    print(json.dumps(counts))


@contextmanager
def capacity():
    root = capacity_root()
    request = suite() if measured else None
    with (root / "queue").open("a") as guard:
        owner = None
        try:
            with exclusive(guard):
                ticket = root / f"wait-{time.monotonic_ns():024d}-{os.getpid()}"
                owner = ticket.open("x+")
                fcntl.flock(owner, fcntl.LOCK_EX)
                if request:
                    os.write(owner.fileno(), request.encode())

            last_notice = float("-inf")
            with phase("capacity-wait"):
                while time.monotonic() < deadline:
                    with exclusive(guard):
                        if time.monotonic() >= deadline:
                            raise Deferred("admission deadline expired")
                        queue = live(root, "wait")
                        used = live(root, "active")
                        first = queue[0] == ticket
                        counts, record = assess(root, queue, used, first)
                        if not first:
                            counts["reason"] = "fifo"
                        if first and len(used) < counts["ceiling"]:
                            active = ticket.with_name(ticket.name.replace("wait-", "active-", 1))
                            data = reserved
                            if measured:
                                data += b"\n" + json.dumps(record).encode() + b"\n"
                                say(f"full-gate: admitted {json.dumps(counts)}")
                            os.ftruncate(owner.fileno(), 0)
                            os.pwrite(owner.fileno(), data, 0)
                            ticket.rename(active)
                            break
                        now = time.monotonic()
                        if now - last_notice >= 5:
                            say(f"full-gate: waiting {now - began:.1f}s"
                                f" (position {queue.index(ticket) + 1}; {json.dumps(counts)})")
                            last_notice = now
                    wait()
                else:
                    raise Deferred("admission deadline expired")
            yield owner.fileno()
        finally:
            if owner is not None:
                with exclusive(guard):
                    owner.close()
                    live(root, "wait")
                    live(root, "active")


def exit_code(code):
    return code if code >= 0 else 128 - code


def run_reserved():
    global run, station
    fd, run, station = os.environ.pop(run_context).split()
    fd = int(fd)
    if os.pread(fd, len(reserved), 0) != reserved:
        raise RuntimeError("no unstarted reservation")
    # region dispatch
    recheck_runtime()
    # endregion dispatch
    # Read the charge from the owner's locked ticket, including late-bound launches.
    metadata = os.pread(fd, 512, len(reserved)).strip()
    # Keep a supervisor alive even if the runner closes its inherited descriptor.
    with subprocess.Popen(command, stdin=3, pass_fds=(fd,)) as child:
        with phase("checking"):
            started = utc()
            try:
                identity = Path(f"/proc/{child.pid}/stat").read_text().rsplit(")", 1)[1].split()[19]
            except (OSError, IndexError):
                identity = None
            info = f"{json.dumps([child.pid, identity])}\n{started}\n".encode()
            os.pwrite(fd, info + metadata + b"\n", 0)
            say(f"Full local gate {run} {station} started {started}")
            code = supervise(child, json.loads(metadata)[:2]) if metadata else child.wait()
            say(f"Full local gate {run} {station} exit {code}")
            return exit_code(code)


def execute(fd):
    # region dispatch
    recheck_runtime()
    # endregion dispatch
    env = os.environ.copy()
    runner = command
    if fd is not None:
        env[run_context] = f"{fd} {run} {station}"
        if not launcher:
            entry_command = ["sh", entry]
            # region dispatch
            if checker:
                entry_command = validated_checker() + ["--shared-helper", "work-loop"]
            # endregion dispatch
            runner = entry_command + ["full-gate", "run", "--", *command]
    with (phase("checking") if fd is None else nullcontext()), subprocess.Popen(
        runner, env=env, stdin=3, pass_fds=(fd,) if fd is not None else (), start_new_session=True
    ) as child:
        if fd is None:
            say(f"Full local gate {run} {station} started {utc()}")
        try:
            while True:
                try:
                    code = child.wait(timeout=5)
                    if fd is None:
                        say(f"Full local gate {run} {station} exit {code}")
                    elif os.pread(fd, len(reserved), 0) == reserved:
                        say(f"full-gate: launcher exit {code} before runner start")
                        return exit_code(code) or 69
                    return exit_code(code)
                except subprocess.TimeoutExpired:
                    heartbeat(force=True)
        except BaseException:
            try:
                os.killpg(child.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            code = child.wait()
            if fd is None:
                say(f"Full local gate {run} {station} exit {code}")
            elif code == -signal.SIGKILL:
                # The killed supervisor cannot close the interval itself.
                _, _, started = os.pread(fd, 128, 0).partition(b"\n")
                if started:
                    say(f"Full local gate {run} {station} exit {code}")
                    say(f"Verification phase {run} {station} checking {started.splitlines()[0].decode()} {utc()}")
            raise


try:
    if station == "run":
        sys.exit(run_reserved())
    if station == "status":
        status()
        sys.exit(0)
    heartbeat(force=True)
    while True:
        push = "push:" + branch
        status = worklock("judge", push) if gate else 0
        if status == 10:
            with phase("branch-wait"):
                say(f"full-gate: waiting on a push to {branch}")
                while status == 10:
                    wait()
                    status = worklock("judge", push)
        if status not in (0, 11):
            raise RuntimeError("branch wait failed")
        with capacity() if policy else nullcontext() as fd:
            if not gate:
                sys.exit(execute(fd))
            status = worklock("acquire", gate)
            if status == 0:
                held = True
                try:
                    heartbeat(force=True)
                    sys.exit(execute(fd))
                except BaseException as exc:
                    if not isinstance(exc, SystemExit):
                        worklock("release", gate)
                    raise
            if status != 10:
                raise RuntimeError("branch admission failed")
except Deferred as exc:
    say(f"full-gate: deferred: {exc}")
    sys.exit(75)
except (OSError, RuntimeError) as exc:
    say(f"full-gate: unavailable: {exc}")
    sys.exit(69)
PY_GATE
;;

tier)
  base_rev=${1-} head=${2-}
  [ -n "$base_rev" ] && [ -n "$head" ] || usage
  config
  ci=null
  case ${3-} in
  --ci)
    trusted=$(sh "$(dirname "$0")/resolve-config.sh" --revision "$base_rev") || exit 0
    ci=$(printf '%s' "$trusted" | jq -ce --argjson live "$resolved" '
      select(.work != false)
      | select(.verify | type == "string" and test("\\S"))
      | select([.verify, .verifyTiers, .verifyCi] == [$live.verify, $live.verifyTiers, $live.verifyCi])
      | .verifyCi | select(type == "object" and (keys == ["jobs","workflow"])
        and (.workflow | type == "string" and test("^[A-Za-z0-9][A-Za-z0-9_.-]*\\.ya?ml\\z"))
        and (.jobs | type == "array" and length > 0 and length == (unique | length)
          and all(.[]; type == "string" and test("\\S"))))' 2>/dev/null) || exit 0
    workflow=$(printf '%s' "$ci" | jq -r '.workflow')
    git cat-file -e "$base_rev:.github/workflows/$workflow" 2>/dev/null || exit 0
    ;;
  '') ;;
  *) usage ;;
  esac
  # Every failure falls through to nothing: a gate that could not be sized is the full gate.
  printf '%s' "$resolved" | jq -e '(if (.work | type) == "object" then .work.branch else null end // "worktree") == "worktree"
    and ((.verifyTiers // []) | length > 0)' >/dev/null 2>&1 || exit 0
  if [ "$ci" = null ]; then base=$(git merge-base "$base_rev" "$head") || exit 0
  else
    base=$(git merge-base --all "$base_rev" "$head") || exit 0
    case $base in *[!0-9a-f]*) exit 0 ;; esac
  fi
  tmp=$(mktemp -d) || exit 0
  trap 'rm -rf "$tmp"' EXIT
  # Every changed path in the whole repository, gitlinks included, whatever this checkout's
  # submodule ignore settings, diff.relative or current directory say.
  changed() { git diff --no-renames --ignore-submodules=none --no-relative --name-only -z "$base" "$head" -- "$@"; }
  changed >"$tmp/all" || exit 0
  [ -s "$tmp/all" ] || exit 0
  set -- ':(top,literal).tituskirch-skills.json' ':(top,literal).tituskirch-skills.yaml' \
    ':(top,literal).tituskirch-skills.yml'
  if [ "$ci" != null ]; then
    set -- "$@" ':(top,literal).github'
    git diff --quiet "$base_rev" "$head" -- "$@" || exit 0
  fi
  changed "$@" >"$tmp/policy" || exit 0
  [ ! -s "$tmp/policy" ] || exit 0
  sort -zu "$tmp/all" >"$tmp/want" || exit 0
  n=$(printf '%s' "$resolved" | jq -e '.verifyTiers | length') || exit 0
  i=0
  while [ "$i" -lt "$n" ]; do
    tier=$(printf '%s' "$resolved" | jq -ce --argjson i "$i" '.verifyTiers[$i]') || exit 0
    if [ "$ci" != null ]; then
      printf '%s' "$tier" | jq -e '(.name | type == "string" and test("\\S"))
        and (.verify | type == "string" and test("\\S"))' >/dev/null 2>&1 || exit 0
    fi
    # git matches the patterns itself, in ONE call: each pattern its own :(glob) pathspec argument.
    specs=$(printf '%s' "$tier" | jq -er '[.paths[] | ":(top,glob)" + .] | @sh') || exit 0
    eval "set -- $specs"
    [ "$#" -gt 0 ] || exit 0
    changed "$@" >"$tmp/hit" || exit 0
    sort -zu "$tmp/hit" >"$tmp/got" || exit 0
    # Covered means the same set of distinct paths, compared byte for byte — never a count.
    if cmp -s "$tmp/want" "$tmp/got"; then
      if [ "$ci" = null ]; then printf '%s\n' "$tier"
      else printf '%s' "$tier" | jq -c --argjson ci "$ci" '. + {ci: $ci}'
      fi
      exit 0
    fi
    i=$((i + 1))
  done
  ;;

ci-proof)
  pr=${1-} pr_repo=${2-} base_branch=${3-} reviewed=${4-}
  case $pr in '' | *[!0-9]*) usage ;; esac
  case $pr_repo in ?*/?*/?*) ;; *) usage ;; esac
  case $reviewed in '' | *[!0-9a-f]*) usage ;; esac
  [ "${#reviewed}" -eq 40 ] && git check-ref-format "refs/heads/$base_branch" || usage
  answer() {
    jq -nc --arg ci "$1" --arg head "$reviewed" --arg evidence "${2-}" '
      {ci: $ci, head: $head} + if $evidence == "" then {} else {evidence: $evidence} end'
    exit
  }
  forge_context github "$pr_repo" "" || answer unreadable destination
  base_remote=$(printf '%s\n' "$target_proof" | jq -er .remote) || answer unreadable destination
  base_rev=refs/remotes/$base_remote/$base_branch
  base=$(git rev-parse --verify "$base_rev^{commit}") || answer unreadable base-ref
  tier=$(sh "$0" tier "$base" "$reviewed" --ci) || answer unreadable tier
  [ -n "$tier" ] || answer ineligible tier
  workflow=$(printf '%s' "$tier" | jq -er '.ci.workflow') || answer unreadable
  want=$(printf '%s' "$tier" | jq -ce '.ci.jobs') || answer unreadable
  api() { gh api "$@" --hostname "$host"; }
  request() {
    row=$(api "repos/$repo/pulls/$pr") || return 1
    printf '%s' "$row" | jq -ce --argjson pr "$pr" --arg repo "$repo" '
      select(.number == $pr and (.head.repo.full_name | ascii_downcase) == ($repo | ascii_downcase)
        and (.base.repo.full_name | ascii_downcase) == ($repo | ascii_downcase))
      | {state, draft, head: .head.sha, branch: .head.ref, base: .base.sha, target: .base.ref, repo: .base.repo.id}'
  }
  request_before=$(request) || answer unreadable request
  printf '%s' "$request_before" | jq -e --arg head "$reviewed" --arg base "$base" --arg target "$base_branch" '
    .state == "open" and .head == $head and .base == $base and .target == $target
    and (.branch | type == "string" and length > 0) and (.repo | type == "number")' >/dev/null || answer moved
  printf '%s' "$request_before" | jq -e '.draft == false' >/dev/null || answer pending

  runs_endpoint="repos/$repo/actions/workflows/$workflow/runs?event=pull_request&head_sha=$reviewed&per_page=100"
  # The workflow path and PR context bind a run before its result is considered.
  context='def matching:
    .event == "pull_request" and .path == $path and .head_sha == $request.head
    and .head_branch == $request.branch and .repository.id == $request.repo
    and .head_repository.id == $request.repo and any(.pull_requests[];
      .number == $pr and .head.ref == $request.branch and .head.sha == $request.head
      and .head.repo.id == $request.repo and .base.ref == $request.target
      and .base.sha == $request.base and .base.repo.id == $request.repo);
    def integer: type == "number" and . > 0 and floor == .;
    def identity: (.id | integer) and (.run_number | integer) and (.run_attempt | integer);'
  run_filter() {
    jq -ce --argjson request "$request_before" --argjson pr "$pr" \
      --arg path ".github/workflows/$workflow" "$context $1"
  }
  newest() {
    pages=$(api "$runs_endpoint" --paginate --slurp) || return 1
    printf '%s' "$pages" | run_filter '
      select(type == "array" and length > 0 and all(.[]; (.workflow_runs | type == "array")))
      | [.[].workflow_runs[]] as $rows
      | select(all(.[]; .total_count == ($rows | length)) and ($rows | length) < 1000)
      | [$rows[] | select(matching)] | select(all(.[]; identity))
      | group_by(.run_number) | select(all(.[]; length == 1)) | last | first // {}'
  }
  listed=$(newest) || answer unreadable workflow-runs
  [ "$listed" != '{}' ] || answer missing
  run_id=$(printf '%s' "$listed" | jq -er .id) || answer unreadable
  run_endpoint="repos/$repo/actions/runs/$run_id"
  current() {
    row=$(api "$run_endpoint") || return 1
    printf '%s' "$row" | run_filter 'select(matching and identity)
      | {id, run_number, run_attempt, status, conclusion}'
  }
  run=$(current) || answer unreadable workflow-run
  expected_run=$(printf '%s' "$listed" | jq -c '{id, run_number, run_attempt, status, conclusion}')
  [ "$run" = "$expected_run" ] || answer pending
  status=$(printf '%s' "$run" | jq -r '[.status,.conclusion] | join("/")')
  case $status in
    completed/success | completed/failure) ;;
    completed/cancelled | queued/* | in_progress/* | waiting/* | pending/* | requested/*) answer pending ;;
    *) answer invalid workflow-result ;;
  esac
  attempt=$(printf '%s' "$run" | jq -er .run_attempt) || answer unreadable
  pages=$(api "$run_endpoint/attempts/$attempt/jobs?per_page=100" --paginate --slurp) || answer unreadable attempt-jobs
  jobs=$(printf '%s' "$pages" | jq -ce --argjson run "$run_id" --argjson attempt "$attempt" --arg head "$reviewed" '
    select(type == "array" and length > 0 and all(.[]; (.jobs | type == "array")))
    | [.[].jobs[]] as $jobs
    | select(all(.[]; .total_count == ($jobs | length))
      and ([$jobs[].id] | unique | length) == ($jobs | length)
      and all($jobs[]; (.id | type == "number" and . > 0 and floor == .)
        and .run_id == $run and .head_sha == $head
        and (if has("run_attempt") then .run_attempt == $attempt else true end)))
    | $jobs') || answer invalid attempt-jobs
  after=$(newest) && now=$(current) || answer unreadable run-readback
  [ "$after" = "$listed" ] && [ "$now" = "$run" ] || answer pending
  request_after=$(request) || answer unreadable request-readback
  [ "$request_after" = "$request_before" ] || answer moved
  url="https://$pr_repo/actions/runs/$run_id/attempts/$attempt"
  if [ "$status" = completed/failure ]; then
    failures=$(printf '%s' "$jobs" | jq -ce --arg workflow "$workflow" \
      --arg url "https://$pr_repo/actions/runs/$run_id/job/" '
      [.[] | select(.status == "completed" and .conclusion == "failure")
        | {workflow: $workflow, name, link: ($url + (.id | tostring))}] | select(length > 0)') || answer invalid failed-jobs
    jq -nc --arg head "$reviewed" --argjson failures "$failures" '{ci: "red", head: $head, failures: $failures}'
    exit
  fi
  printf '%s' "$jobs" | jq -e --argjson want "$want" '
    ([.[].name] | sort) == ($want | sort)
    and all(.[]; .status == "completed" and .conclusion == "success"
      and ([.steps[] | select(.name == "Verify exact head") | [.status, .conclusion]] == [["completed","success"]]))' \
    >/dev/null || answer invalid exact-head-steps
  jq -nc --arg head "$reviewed" --argjson run "$run_id" --argjson attempt "$attempt" \
    --arg workflow "$workflow" --arg url "$url" --argjson jobs "$want" \
    '{ci: "green", head: $head, run: $run, attempt: $attempt, workflow: $workflow, url: $url, jobs: $jobs}'
  ;;

ready)
  pr=${1-} pr_repo=${2-} reviewed=${3-}
  [ -n "$pr" ] && [ -n "$pr_repo" ] && [ -n "$reviewed" ] || usage
  config
  forge_context "" "$pr_repo" "" || exit 1
  # The flip says "this is finished" about the reviewed head and no other.
  if [ "$forge" = gitlab ]; then
    merge_request
    now=$(printf '%s' "$mr" | jq -r '"\(.state) \(.sha // "")"') || now=
  else
    now=$(gh pr view "$pr" --repo "$pr_repo" --json state,headRefOid --jq '"\(.state) \(.headRefOid)"') || now=
  fi
  # A merge has no draft left to mark, and whether it settles the issue is the caller's to judge.
  # A failed read is no state, and no head below.
  case ${now%% *} in OPEN | opened | MERGED | merged | '') ;; CLOSED | closed) echo closed; exit 1 ;; *) echo unreadable; exit 1 ;; esac
  now=${now#* }
  [ "$now" = "$reviewed" ] || { echo "moved${now:+ $now}"; exit 1; }
  if [ "$forge" = gitlab ]; then
    draft=$(printf '%s' "$mr" | jq -r .draft) || draft=
    flip() { glab mr update "$pr" --repo "$web_url" --ready --yes; }
  else
    draft=$(gh pr view "$pr" --repo "$pr_repo" --json isDraft --jq .isDraft) || draft=
    flip() { gh pr ready "$pr" --repo "$pr_repo"; }
  fi
  case $draft in
  true) forge_write "review request $pr, mark head $reviewed ready" &&
    flip >&2 || { echo unreadable; exit 1; } ;;
  false) ;;
  *) echo unreadable; exit 1 ;; # never "already ready"
  esac
  echo ready
  ;;

ci)
  pr=${1-} pr_repo=${2-}
  [ -n "$pr" ] && [ -n "$pr_repo" ] || usage
  shift 2
  expected=$(printf '%s\n' "$@")
  config
  timeout=$(printf '%s' "$resolved" | jq '(if (.work | type) == "object" then .work.review.timeout else null end) // 600') || exit 1
  # The deadline counts from the latest of the un-draft, the head's own commit and its newest
  # pull-request run or check without one, where one was read: a round that flips nothing starts
  # with its push, which can come long after the commit. It bounds the wait and never decides
  # which rows count.
  pushed=
  sha= evidence= failures=null details='{}'
  answer() {
    since=$(printf '%s\n' "$ready" "$head" "$pushed" | grep '^[0-9]' | sort | tail -n 1)
    jq -nc --arg ci "${ci:-unreadable}" --arg since "$since" --arg ready "$ready" \
      --arg sha "$sha" --arg evidence "$evidence" --argjson failures "$failures" \
      --argjson details "$details" --argjson timeout "$timeout" '
      {ci: $ci, left: (if $since == "" then null else [($since | fromdateiso8601) + $timeout - now | floor, 0] | max end),
       ready: $ready, head: (if $sha == "" then null else $sha end)}
      + (if $evidence == "" then {} else {evidence: $evidence} end)
      + (if $failures == null then {} else {failures: $failures} end) + $details'
  }
  if ! forge_context "" "$pr_repo" ""; then
    answer
    exit
  fi
  if [ "$forge" = gitlab ]; then
    merge_request
    # GitLab's times have milliseconds and an offset; `fromdateiso8601` takes neither.
    utc='def utc: capture("^(?<t>.{19})(\\.[0-9]+)?(?<z>Z|[+-][0-9:]+)$") | (.z | gsub("[^0-9]"; "")) as $z
      | (.t + "Z" | fromdateiso8601) - (if .z == "Z" then 0 else ($z[0:2] | tonumber) * 3600 + ($z[2:4] | tonumber) * 60 end
          * (if .z[0:1] == "-" then -1 else 1 end)) | todateiso8601;'
    sha=$(printf '%s' "$mr" | jq -r '.sha // empty') || sha=
    ready=$(gitlab_rows "$api/merge_requests/$pr/notes?per_page=100" "$host") &&
      ready=$(printf '%s' "$ready" | jq -r "$utc"'[.[] | select(.system and (.body | gsub("<[^>]*>"; "")
        | test("^\\s*marked this merge request as \\**ready"))) | .created_at | utc] | max // empty') || ready=unreadable
    head=
    [ -z "$sha" ] || head=$(glab api "$api/repository/commits/$sha" --hostname "$host") &&
      head=$(printf '%s' "$head" | jq -r "$utc"'.committed_date | utc') || head=
    # The pipeline GitLab shows for the merge request, which is a branch's or a schedule's where the
    # merge request has none, and only where it ran on the head itself. A merged result's ran on a
    # commit of its own, which does not say which head it merged.
    ci=
    [ -z "$sha" ] || [ "$ready" = unreadable ] || ci=$(printf '%s' "$mr" | jq -r --arg expected "$expected" '
      (if $expected == "" then "none" else "missing" end) as $silent
      | .sha as $head | if has("head_pipeline") then .head_pipeline else {source: "merge_request_event", sha: $head} end
      | if .source != "merge_request_event" then $silent
        elif .sha != $head then if (.ref // "" | test("^refs/merge-requests/.*/(merge|train)$")) then "unreadable" else $silent end
        elif .status == "success" then "green"
        elif .status == "failed" then "red"
        elif .status == "skipped" then $silent
        elif (.status // "" | test("^(created|waiting_for_resource|preparing|pending|running|scheduled|manual|canceling|canceled)$")) then "pending"
        else "unreadable" end') || ci=
    # Marking ready normally starts no new pipeline, so the draft's counts, and the caller is told its age.
    created=$(printf '%s' "$mr" | jq -r "$utc"'.head_pipeline | select(.source == "merge_request_event") | .created_at | utc') || ci=
    pipeline_sha=$(printf '%s' "$mr" | jq -r '.head_pipeline.sha // empty') || pipeline_sha=
    if [ -n "$pipeline_sha" ] && [ "$pipeline_sha" = "$sha" ]; then
      pushed=$created
    elif [ -n "$pipeline_sha" ] && [ -n "$created" ]; then
      evidence="pipeline-head-mismatch: $pipeline_sha"
    fi
    if [ "$ready" = unreadable ]; then evidence=notes-unreadable
    elif [ -z "$sha" ]; then evidence=head-unreadable
    elif [ "${ci:-unreadable}" = unreadable ] && [ -z "$evidence" ]; then evidence=pipeline-unreadable
    fi
    if [ "$ci" = red ]; then
      failures=$(printf '%s' "$mr" | jq -c '[.head_pipeline | {id, link: .web_url}]') || exit 1
    fi
    row=$(answer) || exit 1
    printf '%s' "$row" | jq -c --arg created "$created" '. + {created: $created}'
    exit
  fi
  host=${pr_repo%%/*} repo=${pr_repo#*/}
  # The newest un-draft, one candidate per page. Empty: the PR never was a draft.
  ready=$(gh api "repos/$repo/issues/$pr/timeline" --hostname "$host" --paginate \
    --jq '[.[] | select(.event == "ready_for_review") | .created_at] | max // empty') || ready=unreadable
  [ "$ready" = unreadable ] || ready=$(printf '%s\n' "$ready" | grep '^[0-9]' | sort | tail -n 1)
  pr_head() { gh pr view "$pr" --repo "$pr_repo" --json headRefOid --jq .headRefOid; }
  sha=$(pr_head) || sha=
  head=
  [ -z "$sha" ] || head=$(gh api "repos/$repo/commits/$sha" --hostname "$host" --jq '.commit.committer.date // empty') || head=
  # The status is routine: 8 while runs are pending, 1 on a failure or without any check, which
  # gh says on stderr only. Anything else that is no list is a failed read.
  log=$(mktemp) || exit 1
  check_status=0
  checks=$(gh pr checks "$pr" --repo "$pr_repo" --json name,workflow,event,bucket,link,startedAt 2>"$log") || check_status=$?
  if [ "$check_status" -eq 1 ] && [ -z "$checks" ] && grep -q '^no checks reported' "$log"; then checks='[]'; fi
  case $check_status in 0 | 1 | 8) ;; *) checks= ;; esac
  rm -f "$log"
  # The rows that concern this pull request, each with its run id. A run for another event on the
  # same commit — a push run, a schedule — is another context and says nothing about it. A row
  # with no event is a status or an app check, which has no run. What is no list leaves `rows` empty.
  rows=$(printf '%s' "$checks" | jq -sc '
    if length != 1 or (.[0] | type) != "array" or any(.[0][];
       type != "object" or (.bucket | IN("pass", "fail", "pending", "skipping", "cancel") | not))
    then error("no complete checks list") else .[0] end | map(
    select((.event // "") == "" or ((.event // "") | startswith("pull_request")) or .event == "merge_group")
    | .id = if (.workflow // "") == "" then null else ((.link // "" | capture("/actions/runs/(?<id>[0-9]+)").id) // null) end)' 2>/dev/null) || rows=
  if [ "$ready" = unreadable ]; then evidence=timeline-unreadable
  elif [ -z "$sha" ]; then evidence=head-unreadable
  elif [ -z "$rows" ]; then evidence=checks-unreadable
  else
    after=$(pr_head) || after=
    if [ -z "$after" ]; then evidence=head-unreadable
    elif [ "$sha" != "$after" ]; then evidence="head-changed-to: $after"
    fi
  fi
  [ -z "$evidence" ] || { answer; exit; }
  # Red is red, whenever it ran and whatever its run would say.
  ci=$(printf '%s' "$rows" | jq -r 'if any(.[]; .bucket == "fail") then "red" else empty end') || exit 1
  if [ "$ci" = red ]; then
    evidence=runs-unchecked
    failures=$(printf '%s' "$rows" | jq -c '[.[] | select(.bucket == "fail") | {workflow, name, link}]') || exit 1
  else
    # {run id: {created_at, status, conclusion}}, a run that cannot be read left out. A job can
    # start long after its run, and a re-run keeps the draft state its run was created with, so
    # only the run's creation says which side of the un-draft a row is on. A job behind `needs`
    # has no row before its turn, so only the run says that nothing more comes.
    runs='{}'
    for id in $(printf '%s' "$rows" | jq -r '[.[].id | values] | unique[]'); do
      run=$(gh api "repos/$repo/actions/runs/$id" --hostname "$host" --jq '{created_at, status, conclusion}') &&
        run=$(printf '%s' "$runs" | jq -c --arg id "$id" --argjson run "$run" '.[$id] = $run') && runs=$run
    done
    # A check without a run counts by its own start, which is Go's zero time before it has one.
    pushed=$(printf '%s' "$rows" | jq -r --argjson runs "$runs" '[$runs[].created_at, (.[] | select(.id == null).startedAt)
      | strings | select(. > "0002")] | max // empty') || exit 1
    poll=$(
# review-ci:begin
printf '%s' "$rows" | jq -c --arg flip "$ready" --arg expected "$expected" --argjson runs "$runs" '
  ($expected | split("\n") | map(select(length > 0))) as $want
  # A workflow that skipped work may be gated on the draft state: whatever its run from before
  # the un-draft passed, it may have passed over that. Any skip tells, since gh shows only the
  # newest row of a name.
  | map(select(.bucket == "skipping")) as $skips
  | map(.run = if .id == null then {} else $runs[.id] end) as $rows   # null: not readable
  | ($rows | map(select(
      # `skipping` is a job declining to answer, never an answer. Its run may still give one.
      (.bucket != "skipping" or (.id != null and .run.status != "completed"))
      and (.id == null or .run == null or $flip == ""
        or .run.created_at >= $flip                                # this round’s own run
        or (.bucket != "skipping" and .run.status != "completed")  # still at work on the draft
        or (.workflow as $w | all($skips[]; .workflow != $w)))     # ran for real on the draft
    ))) as $counted
  # Expected and not reported yet. What a job reports itself has its workflow’s name and no run.
  | ($want | map(. as $w | select(all($counted[]; .workflow != $w or .id == null)))) as $missing
  | if ($missing | length) > 0 then
      {ci: "missing", missingWorkflows: $missing}
      + ([$rows[] | .workflow as $w | select(($missing | index($w)) != null and .id != null
           and .run.created_at != null and $flip != "" and .run.created_at < $flip)
           | {workflow, id}] | unique_by(.id)
         | if length > 0 then {staleRuns: .} else {} end)
    elif any($counted[]; .bucket == "pending" or .bucket == "cancel"
      or (.id != null and .run != null and .run.conclusion != "success")) then {ci: "pending"}
    elif any($counted[]; .run == null) then {ci: "unreadable"}
    elif ($counted | length) == 0 then {ci: "none"}
    else {ci: "green"} end'
# review-ci:end
    ) || exit 1
    ci=$(printf '%s\n' "$poll" | jq -r .ci) || exit 1
    details=$(printf '%s\n' "$poll" | jq -c 'del(.ci)') || exit 1
    if [ "$ci" = unreadable ]; then evidence=runs-unreadable; fi
  fi
  answer
  ;;

hint-route)
  kind=${1-}
  case $kind in hardening | style) ;; *) usage ;; esac
  resolver=$(dirname "$0")/resolve-config.sh
  config
# hint-route:begin
# $resolver is the resolver, $resolved the resolved config, $kind is hardening or style.
# Prints the route this run may write under for that kind: the effective value where the
# committed config, resolved under the same profile, carries exactly the same one, else "list".
# The profile comes from the same environment, and --repo keeps the clone's private layers.
# A default profile HEAD does not define falls back to its base, so a HEAD that selects
# another profile than the working config pins nothing.
held='{}'
if revision=$(git rev-parse --verify HEAD 2>/dev/null) &&
  committed=$(sh "$resolver" --revision "$revision" --committed-only --with-provenance) &&
  [ -n "$committed" ] && current=$(sh "$resolver" --explain) &&
  [ "$(printf '%s' "$committed" | jq -c .profile)" = "$(printf '%s' "$current" | jq -c .profile)" ]; then
  held=$(printf '%s' "$committed" | jq -c .config) || held='{}'
fi
# `// "list"` would turn a configured false into "list"; has() keeps false as false.
route_of='(.work.review.hints.followUp // {}) as $f | if ($f | has($k)) then $f[$k] else "list" end'
effective=$(printf '%s' "$resolved" | jq -cS --arg k "$kind" "$route_of") || exit 1
pinned=$(printf '%s' "$held" | jq -cS --arg k "$kind" "$route_of") || pinned='"list"'
same_target() {
  printf '%s\n%s\n' "$held" "$resolved" | jq -es '
    def destination: (.work.tracker? // .issue.tracker?) as $tracker
      | [$tracker] + (if $tracker == "linear" then [
        .work.linear.workspace? // .issue.linear.workspace?,
        .work.linear.team? // .issue.linear.team?, .work.labels.repo?]
        elif $tracker == "local" then [
          .work.local.dir? // .issue.local.dir? // ".agents/issues", .pr.base?]
        else [] end);
    (.[0] | destination) == (.[1] | destination)' >/dev/null || return 1
  forgewriter=$(printf '%s\n' "$resolved" | jq -r '
    (.work | objects | .tracker) // (.issue | objects | .tracker) // empty') || return 1
  case $forgewriter in
    github|gitlab)
      tracker_context "$forgewriter" &&
        heads=$(origin_heads) &&
        on_published_branch "$revision" &&
        forge_resolve --revision "$revision" --committed-only --expect "$target_proof" --implicit-write >/dev/null ;;
    *) return 0 ;;
  esac
}
if [ "$effective" = "$pinned" ] && same_target; then
  echo "$effective"
else
  echo "followUp.$kind: committed route or destination differs — routed as list" >&2
  echo '"list"'
fi
# hint-route:end
  ;;

hint-issue)
  id=${1-} n=${2-} sha=${3-} title=${4-}
  [ -n "$title" ] || usage
  hint_input
  config
  tracker_context github || exit 1
# hint-followup-issue:begin
# Every OPEN issue whose body carries the id line, lowest number first, over every page, one JSON
# object per line. The REST list pages through all of them (gh issue list stops at its --limit)
# and carries pull requests too, which are dropped. The id is matched as a whole line of data,
# never as search text.
carrying() {
  raw=$(gh api "repos/$repo/issues?state=open&per_page=100" --hostname "$host" --paginate \
    --jq '.[] | select(.pull_request == null) | {number, body: (.body // "")}') || return 1
  printf '%s\n' "$raw" | jq -s -c --arg want "Hint id: $id" '
    map(select(.body | split("\n") | map(rtrimstr("\r")) | any(. == $want)))
    | sort_by(.number) | .[] | {number}'
}
# More than one open issue carrying the id is left exactly as it is: no close, whoever wrote them.
# The hint is at its destination all the same, so the line names every match for a human to
# merge and the block exits 0: a duplicate never holds the source issue out of done.
duplicate() {
  echo "duplicate $(printf '%s\n' "$found" | jq -s -r 'map("#\(.number)") | join(" ")')"
  exit 0
}
found=$(carrying) || exit 1
case $(printf '%s\n' "$found" | jq -s length) in
0) ;;
1) echo "linked #$(printf '%s\n' "$found" | jq -r .number)"; exit 0 ;;
*) duplicate ;;
esac
triage=$(optional_label github needsTriage) || exit 1
forge_write "create issue titled $title" || exit 1
url=$(gh issue create --repo "$pr_repo" --title "$title" \
  --body "$(printf '%s\n\nFrom #%s at %s\n\nHint id: %s\n' "$text" "$n" "$sha" "$id")" \
  ${triage:+--label "$triage"}) || exit 1
mine=${url##*/}
# A concurrent review may have created the same id meanwhile. A second look that failed, or that
# does not show this run's own issue, settles nothing; one that shows a second match is a duplicate.
found=$(carrying) || exit 1
# jq -e is no test here: jq 1.6 exits 0 on empty input, so the answer is compared as text.
seen=$(printf '%s\n' "$found" | jq -s --arg mine "$mine" 'any(.[]; (.number | tostring) == $mine)')
[ "$seen" = true ] || { echo "inconclusive $id: #$mine is not in the second look" >&2; exit 1; }
[ "$(printf '%s\n' "$found" | jq -s length)" = 1 ] || duplicate
echo "created #$mine"
# hint-followup-issue:end
  ;;

hint-collect)
  c=${1-} id=${2-} n=${3-} sha=${4-}
  hint_input
  # One entry is one line.
  [ "$(printf '%s\n' "$text" | wc -l)" -eq 1 ] || usage
# hint-followup-collect:begin
# The collection must be an open issue. Exit 3 is "the missing collection" in the review's
# reference; a read that failed for another reason says nothing about it. What is no issue
# number (`#95`, a URL) never gets into the path, where it would address something else.
case $c in '' | 0* | *[!0-9]*) echo "collection '$c' unusable: not an issue number" >&2; exit 3 ;; esac
config
tracker_context github || exit 1
log=$(mktemp) || exit 1
state=$(gh api "repos/$repo/issues/$c" --hostname "$host" --jq 'if .pull_request then "a pull request" else .state end' 2>"$log") ||
  state="unread $(cat "$log")"
rm -f "$log"
case $state in
open) ;;
unread*'(HTTP 404)'* | unread*'(HTTP 410)'*) echo "collection #$c unusable: not an issue" >&2; exit 3 ;;
unread*) echo "collection #$c: $state" >&2; exit 1 ;;
*) echo "collection #$c unusable: $state" >&2; exit 3 ;;
esac
# The entry exactly as Where hints go shows it.
entry=$(printf -- '- [ ] `%s` — %s · from #%s at %s' "$id" "$text" "$n" "$sha")
# Every ENTRY on the collection carrying this id, one JSON object per line: where it is and
# whether it is ticked. An entry is a checkbox line, not the place holding it, so a description or
# a comment with two such lines yields two entries. The description comes first, its entries as
# "description line <k>", then each comment, oldest first, over every page. Each read's status is
# checked before its output is used.
holding() {
  desc=$(gh api "repos/$repo/issues/$c" --hostname "$host" --jq '.body // ""') || return 1
  raw=$(gh api "repos/$repo/issues/$c/comments?per_page=100" --hostname "$host" --paginate \
    --jq '.[] | {id, created_at, body: (.body // "")}') || return 1
  printf '%s\n' "$raw" | jq -s -c --arg id "$id" --arg desc "$desc" '
    def entries: split("\n") | map(rtrimstr("\r")) | to_entries
      | map(select(.value as $l | ["- [ ] `\($id)`", "- [x] `\($id)`", "- [X] `\($id)`"]
                                  | any(. as $h | $l | startswith($h)))
            | {line: (.key + 1), checked: (.value | startswith("- [ ]") | not)});
    ($desc | entries | map({where: "description", line, checked}))
    + (sort_by(.created_at, .id)
       | map(.id as $cid | .body | entries | map({where: "comment", id: $cid, line, checked})) | add // [])
    | .[]'
}
# Each entry's place and state: "description line <k>" or "comment <id>" (with "line <k>" where
# that comment holds more than one), then checked or unchecked.
places() {
  printf '%s\n' "$found" | jq -s -r '. as $all | map(. as $e
    | (if .where == "description" then "description line \(.line)"
       else "comment \(.id)" + (if ([$all[] | select(.where == "comment" and .id == $e.id)] | length) > 1
                                 then " line \(.line)" else "" end) end)
      + (if .checked then " checked" else " unchecked" end)) | join(", ")'
}
# More than one entry carrying the id is left exactly as it is: no comment is deleted and the
# description is never rewritten, whoever wrote them. The hint is in the collection all the same,
# so the line names every entry, with its state, for a human to merge, and the block exits 0.
duplicate() {
  echo "duplicate #$c: $(places)"
  exit 0
}
found=$(holding) || exit 1
case $(printf '%s\n' "$found" | jq -s length) in
0) ;;
# "checked" is a hint that came back after a human marked it done, which the verdict reports.
1) echo "linked #$c $(printf '%s\n' "$found" | jq -r 'if .checked then "checked" else "unchecked" end')"; exit 0 ;;
*) duplicate ;;
esac
forge_write "comment on issue #$c" || exit 1
url=$(gh issue comment "$c" --repo "$pr_repo" --body "$entry") || exit 1
mine=${url##*issuecomment-}
# A concurrent review may have added the same id meanwhile. A second look that failed, or that
# does not show this run's own comment, settles nothing; one that shows a second entry is a duplicate.
found=$(holding) || exit 1
seen=$(printf '%s\n' "$found" | jq -s --arg mine "$mine" 'any(.[]; .where == "comment" and (.id | tostring) == $mine)')
[ "$seen" = true ] || { echo "inconclusive $id: comment $mine on #$c is not in the second look" >&2; exit 1; }
[ "$(printf '%s\n' "$found" | jq -s length)" = 1 ] || duplicate
echo "added #$c"
# hint-followup-collect:end
  ;;

label)
  case ${1-} in github | gitlab | local) ;; *) usage ;; esac
  case ${2-} in needsTriage | refining | awaitingApproval | reviewing | hold) ;; *) usage ;; esac
  config
  name=$(optional_label "$1" "$2") || exit 1
  printf '%s\n' "${name:-false}"
  ;;

candidates)
  case ${1-} in github | gitlab) ;; *) usage ;; esac
  config
  tracker_context "$1" || exit 1
  # Every state the config enables, the two refinement states with them.
  lifecycle=$(printf '%s' "$resolved" | jq -c '
    ((if (.work | type) == "object" then .work.labels else null end) // {}) as $l
    | {approved: "ai: approved", implementing: "ai: implementing", awaitingReview: "ai: awaiting review",
       reviewing: "ai: reviewing", changesRequested: "ai: changes requested", escalated: "ai: escalated",
       accepted: "ai: accepted", blocked: "ai: blocked", refining: "ai: refining",
       awaitingApproval: "ai: awaiting approval"}
    | to_entries | map(if $l[.key] == null then .value else $l[.key] end | select(. != false and . != ""))') || exit 1
  # A page that fails after the first has already printed the ones before it, so the status is
  # checked before any row is used.
  if [ "$1" = github ]; then
    # The endpoint lists pull requests too; they carry a `pull_request` key.
    issues=$(gh api "repos/$repo/issues?state=open&per_page=100" --hostname "$host" --paginate \
      --jq '.[] | select(.pull_request == null)
            | {number, title, labels: [.labels[].name], createdAt: .created_at}') || issues=unread
  else
    issues=$(gitlab_rows "$api/issues?state=opened&per_page=100" "$host") &&
      issues=$(printf '%s' "$issues" | jq -c '.[] | {number: .iid, title, labels, createdAt: .created_at}') || issues=unread
  fi
  [ "$issues" != unread ] || { echo "work-loop: the open issues could not be read to the last page" >&2; exit 1; }
  printf '%s\n' "$issues" | jq -sc --arg tracker "$1" --argjson lifecycle "$lifecycle" '
    def is($l): if $tracker == "github" then test("\\A\\Q\($l | split("\\E") | join("\\E\\\\E\\Q"))\\E\\z"; "i") else . == $l end;
    map(select(any(.labels[]; any(is($lifecycle[]); .)) | not))'
  ;;

grant)
  key=append proof= append_ineffective= append_request=
  if [ "${1-}" = replace ]; then key=replaceBody; shift; fi
  if [ "${1-}" = --proof ]; then proof=1; shift; fi
  [ "$#" -eq 0 ] || usage
  append_note() {
    [ -z "$append_ineffective" ] ||
      echo "work-loop: work.refine.append has no effect on $tracker (the tracker takes no append); work.refine.replaceBody is $1" >&2
  }
  refuse() {
    append_note 'not authorized'
    echo "work-loop: no grant: $1" >&2
    echo false
    exit 0
  }
  unread() {
    append_note 'unverified'
    echo "work-loop: the grant could not be read: $1" >&2
    exit 1
  }
  resolver=$(dirname "$0")/resolve-config.sh
  # Include only the settings that select the active tracker's destination.
  dest='(.work.tracker // .issue.tracker) as $t | {tracker: $t}
    + if $t == "local" then {dir: (.work.local.dir // .issue.local.dir // ".agents/issues")}
      elif $t == "linear" then {workspace: (.work.linear.workspace // .issue.linear.workspace),
        team: (.work.linear.team // .issue.linear.team), repo: .work.labels.repo}
      else {} end'
  current=$(sh "$resolver" --grant-evidence) || exit $?
  [ -n "$current" ] || refuse "the working tree has no config"
  working=$(printf '%s' "$current" | jq -c .config) || unread "the working config"
  if printf '%s' "$working" | jq -e '.work == false' >/dev/null; then
    refuse "the work skills are off"
  fi
  tracker=$(printf '%s' "$working" | jq -r '.work.tracker // .issue.tracker // empty') || unread "the tracker"
  case $tracker in github | gitlab)
    if printf '%s' "$working" | jq -e '.work | objects | .refine | objects | .append == true' >/dev/null; then
      append_ineffective=1
      if [ "$key" = append ]; then append_request=1; key=replaceBody; fi
    fi ;;
  esac
  host= project=
  case $key:$tracker in
    append:local | append:linear | replaceBody:linear) ;;
    replaceBody:github | replaceBody:gitlab)
      forge_context "$tracker" || refuse "origin does not name a verified $tracker project"
      forge_resolve --expect "$target_proof" --implicit-write >/dev/null ||
        refuse "the effective origin destination has not been reconciled"
      project=$repo
      ;;
    append:*) refuse "the tracker takes no append" ;;
    *) refuse "the tracker takes no whole-body replacement" ;;
  esac
  want=$(printf '%s' "$working" | jq -c --arg host "$host" "$dest") || unread "the destination"
  case $tracker in
    linear) printf '%s' "$want" | jq -e '.workspace | strings | length > 0' >/dev/null ||
      refuse "the config names no Linear workspace" ;;
  esac
  # The tree whose commit governs the destination: on local the main working tree, which
  # holds the store (`git worktree list` prints it first, from inside any worktree).
  case $(printf '%s' "$want" | jq -r .tracker) in
    local)
      gov=$(git worktree list --porcelain) || unread "no tree governs the write"
      [ "$(printf '%s\n' "$gov" | sed -n 2p)" != bare ] || refuse "a bare repository has no main working tree to hold the store"
      gov=$(printf '%s\n' "$gov" | sed -n '1s/^worktree //p')
      ;;
    *) gov=$(git rev-parse --show-toplevel) ;;
  esac && [ -n "$gov" ] || unread "no tree governs the write"
  # Scope uses the clone's verified web identity, including its web port.
  scope_target=$want
  case $tracker in
    github | gitlab)
      scope_target=$(jq -cn --arg tracker "$tracker" --arg host "$host" --arg project "$project" '
        {tracker: $tracker, host: $host, project: $project}') || unread "the origin project"
      ;;
    local)
      store_path=$(CDPATH= cd -- "$gov/$(printf '%s' "$want" | jq -r .dir)" 2>/dev/null && pwd -P) || store_path=
      scope_target=$(jq -cn --arg store "$store_path" '{tracker:"local", store:$store}') || unread "the store"
      ;;
  esac
  matching_scope() {
    jq -cS --arg key "$key" --argjson bound "${scope_target:-null}" '
      (.global | .work | objects | .refine | objects) as $refine
      | (.config | .work | objects | .refine | objects) as $effective
      | if $refine[$key] != true or $effective[$key] != true or
          ($refine.scope | type) != "array" or ($effective.scope | type) != "array" or $bound == null
        then []
        else [$refine.scope[] | objects | . as $entry
          | select(any($effective.scope[]; . == $entry)) | select(
          if $bound.tracker == "github" or $bound.tracker == "gitlab" then
            ((.host // "") | strings | ascii_downcase) == $bound.host
              and (.tracker == $bound.tracker)
            and (if has("project") then
              keys == ["host", "project", "tracker"] and .project == $bound.project
            else
              keys == ["host", "namespace", "tracker"] and
              .namespace == ($bound.project | split("/") | .[:-1] | join("/"))
            end)
          elif $bound.tracker == "linear" then
            ($bound.team | strings | length > 0) and
            . == ($bound | with_entries(select(.value != null)))
          else $bound.store != "" and . == $bound
          end)] | unique end'
  }
  scopes=$(printf '%s' "$current" | matching_scope) || unread "the global refinement scope"

  # Every commit the grant has to stand at: the governing HEAD, which origin must hold; on
  # local the fetched origin tip of pr.base, the branch the store is written on, whether or
  # not anything tracks it; and the tip of the origin branch that HEAD's branch tracks.
  # A store commit is not a grant and does not void one: unpushed single-parent commits that
  # touch the store alone (a claim, a sibling worker's hand-off) are stepped past, and the
  # grant is read at the first commit below them. Git matches the store as a pathspec, so
  # `./x/` is `x` and a name Git would quote is matched as it is stored.
  head=$(git -C "$gov" rev-parse HEAD 2> /dev/null) || head=
  store=$(printf '%s' "$want" | jq -r '.dir // empty')
  store=${store#./}; store=${store%/}
  native=
  case $tracker in github | gitlab)
    native=1
    heads=$(origin_heads) || refuse "the verified origin's published branches are unreadable"
    ;;
  esac
  pushed() {
    if [ -n "$native" ]; then on_published_branch "$1"; return; fi
    on=$(git -C "$gov" for-each-ref --contains "$1" refs/remotes/origin) || unread "the branches of origin"
    [ -n "$on" ]
  }
  while [ -n "$store" ] && [ -n "$head" ] && ! pushed "$head"; do
    parent=$(git -C "$gov" log -1 --format=%P "$head") || unread "$head"
    case $parent in '' | *' '*) break ;; esac
    git -C "$gov" diff-tree --quiet --no-commit-id -r "$head" -- \
      ":(top)" ":(top,exclude,literal)$store/" > /dev/null
    case $? in 0) head=$parent ;; 1) break ;; *) unread "$head" ;; esac
  done
  [ -n "$head" ] || refuse "the tree that governs the write has no commit"
  pushed "$head" || refuse "$head is on no branch of origin"
  revs=$head
  if [ "$(printf '%s' "$want" | jq -r .tracker)" = local ]; then
    # pr.base falls back to origin's default branch, as the store's own assert reads it.
    base=$(printf '%s' "$working" | jq -er '.pr.base // empty' 2> /dev/null) || base=
    [ -n "$base" ] || base=$(git -C "$gov" symbolic-ref --short refs/remotes/origin/HEAD 2> /dev/null | sed 's|^origin/||')
    [ -n "$base" ] || refuse "pr.base does not resolve"
    tip=$(git -C "$gov" rev-parse -q --verify "refs/remotes/origin/$base^{commit}") ||
      refuse "origin/$base is not there to read"
    revs="$revs $tip"
  fi
  # What the branch is configured to track, whether or not that ref is still there; a detached
  # HEAD tracks nothing. A branch of origin outside the fetch refspec has no ref here at all.
  branch=$(git -C "$gov" symbolic-ref -q HEAD)
  case $? in 0) ;; 1) branch= ;; *) unread "the branch of HEAD" ;; esac
  if [ -n "$branch" ]; then
    up=$(git -C "$gov" for-each-ref --format='%(upstream)' "$branch") || unread "the upstream of $branch"
    tracks() {
      value=$(git -C "$gov" config --get "branch.${branch#refs/heads/}.$1")
      [ $? -le 1 ] || unread "the upstream of $branch"
    }
    tracks merge; merge=$value
    tracks remote
    [ -n "$up" ] || [ "$value" != origin ] || [ -z "$merge" ] || up="refs/remotes/origin/${merge#refs/heads/}"
    case $up in refs/remotes/origin/*)
      if [ -n "$native" ]; then
        tracked_ref=$(git -C "$gov" for-each-ref --format='%(upstream:remoteref)' "$branch") ||
          unread "the published ref for $branch"
        tip=$(printf '%s\n' "$heads" | awk -v ref="${tracked_ref:-$merge}" '$2 == ref { print $1 }')
        [ -n "$tip" ] && git -C "$gov" cat-file -e "$tip^{commit}" 2>/dev/null ||
          refuse "$up, which $branch tracks, is not published or needs a fresh fetch"
      else
        tip=$(git -C "$gov" rev-parse -q --verify "$up^{commit}") ||
          refuse "$up, which $branch tracks, is not there to read"
      fi
      revs="$revs $tip"
      ;;
    esac
  fi
  # A default profile a commit does not define falls back to its base, so each commit has to
  # select the profile the working config selects, or its base grant answers for another one.
  profile=$(printf '%s' "$current" | jq -c .profile) && [ -n "$profile" ] || unread "the selected profile"
  source=repo
  seen=' '
  for rev in $revs; do
    case $seen in *" $rev "*) continue ;; esac
    seen="$seen$rev "
    evidence=$(sh "$resolver" --repo "$gov" --revision "$rev" --grant-evidence) ||
      case $? in
        11|12|13|14) refuse "no config resolves at $rev" ;;
        *) unread "the config at $rev" ;;
      esac
    [ -n "$evidence" ] || refuse "no config resolves at $rev"
    [ "$(printf '%s' "$evidence" | jq -c .profile)" = "$profile" ] ||
      refuse "another profile is selected at $rev"
    case $tracker in github|gitlab)
      forge_resolve --repo "$gov" --revision "$rev" --expect "$target_proof" --implicit-write >/dev/null ||
        refuse "the destination at $rev has not been reconciled" ;;
    esac
    standing=$(printf '%s' "$evidence" | jq -r --arg key "$key" '
      .committed | (.work // {}) as $work
      | if (has("work") and (.work | type) != "object") or
          ($work | type == "object" and has("refine") and (.refine | type) != "object")
        then "refused"
        else ($work.refine // {})
          | if has($key) then if .[$key] == true then "true" else "refused" end else "absent" end
        end') || unread "the committed refinement setting at $rev"
    case $standing in
      refused) refuse "work.refine.$key is not true at $rev (the repository refuses it)" ;;
      true)
        printf '%s' "$evidence" | jq -e --arg host "$host" --argjson want "$want" \
          ".committed | ($dest) == \$want" >/dev/null 2>&1 ||
          refuse "the config at $rev names another destination"
        ;;
      absent) source=global ;;
    esac
    if [ "$standing" = absent ]; then
      resolved=$(printf '%s' "$evidence" | jq -c .config) || unread "the config at $rev"
      if [ -z "$scopes" ] || [ "$scopes" = '[]' ]; then
        refuse "work.refine.$key is not true at $rev and no global scope matches"
      fi
      rev_scopes=$(printf '%s' "$evidence" | matching_scope) || unread "the global refinement scope at $rev"
      [ "$scopes" = "$rev_scopes" ] || refuse "the global scope changed"
      printf '%s' "$resolved" | jq -e --arg host "$host" --argjson want "$want" \
        "($dest) == \$want" >/dev/null 2>&1 || refuse "the config at $rev names another destination"
      if [ "$tracker" = local ]; then
        rev_base=$(printf '%s' "$resolved" | jq -r '.pr.base // empty') || unread "pr.base at $rev"
        [ -n "$rev_base" ] || rev_base=$(git -C "$gov" symbolic-ref --short refs/remotes/origin/HEAD 2>/dev/null | sed 's|^origin/||')
        [ "$base" = "$rev_base" ] || refuse "pr.base at $rev names another store branch"
      fi
    fi
  done
  [ -z "$native" ] || forge_resolve --expect "$target_proof" --implicit-write >/dev/null ||
    refuse "the effective origin destination changed while checking the grant"
  append_note authorized
  if [ -n "$append_request" ]; then echo false; exit 0; fi
  if [ "$source" = global ]; then
    echo "work-loop: work.refine.$key authorized by global scope" >&2
  else
    scopes=
  fi
  if [ -n "$proof" ]; then
    artifact=$(printf '%s\n' "${target_proof:-null}" | jq -c 'if . == null then null else {id, fingerprint} end')
    binding=$(printf '%s\n' "$key" "$source" "$profile" "$want" "$scope_target" "$artifact" "${base-}" "$scopes" |
      git hash-object --stdin) || unread "the grant binding"
    jq -cn --arg source "$source" --arg binding "$binding" '{source:$source,binding:$binding}'
  else
    echo true
  fi
  ;;

pending-write)
  [ $# -eq 2 ] || usage
  case $1 in github:?* | gitlab:?* | linear:?* | local:?*) ;; *) usage ;; esac
  case $2 in '' | *[!0-9a-f]*) usage ;; esac
  case ${#2} in 40 | 64) ;; *) usage ;; esac
  pending_error() { printf 'work-loop: pending write: %s\n' "$1" >&2; exit 1; }
  common=$(git rev-parse --path-format=absolute --git-common-dir) || pending_error 'cannot read the Git common directory'
  issue=$(printf '%s' "$1" | git hash-object --stdin) || pending_error 'cannot hash the issue reference'
  dir="$common/tituskirch-skills/work/refine-proposals/$issue/$2"
  umask 077
  mkdir -p "$dir" || pending_error 'cannot create the proposal directory'
  scratch=$(mktemp -d "$dir/.pending.XXXXXXXX") || pending_error 'cannot stage the proposal'
  trap 'rm -rf "$scratch"' EXIT
  trap 'exit 1' HUP INT TERM
  cat > "$scratch/append" && [ -s "$scratch/append" ] || pending_error 'empty or unreadable append bytes'
  hash=$(git hash-object --no-filters "$scratch/append") || pending_error 'cannot hash the proposal'
  mv "$scratch/append" "$scratch/$hash" && chmod 400 "$scratch/$hash" || pending_error 'cannot prepare the proposal file'
  # A hard link publishes all bytes at once and cannot overwrite a prior proposal.
  ln "$scratch/$hash" "$dir" 2>/dev/null || :
  path="$dir/$hash"
  [ -f "$path" ] && [ ! -L "$path" ] && [ "$(git hash-object --no-filters "$path")" = "$hash" ] ||
    pending_error 'the published file is missing or failed hash verification'
  jq -cn --arg path "$path" --arg hash "$hash" '{$path, $hash}'
  ;;

store-branch)
  [ $# -eq 0 ] || usage
  config
  shared=$(printf '%s' "$resolved" | jq -r '
    select((.work.tracker? // .issue.tracker?) == "local") | .work.branch? // empty') || exit 1
  case $shared in branch:*) shared=${shared#branch:} ;; *) exit 0 ;; esac
  # pr.base as the store's own assert reads it, which also answers for one that does not resolve.
  base=$(printf '%s' "$resolved" | jq -er '.pr.base // empty' 2> /dev/null) || base=
  [ -n "$base" ] || base=$(git symbolic-ref --short refs/remotes/origin/HEAD 2> /dev/null | sed 's|^origin/||')
  [ -n "$base" ] && [ "$base" != "$shared" ] || exit 0
  echo "work-loop: the tracker is local and its issue files are kept on pr.base, but work.branch is branch:$shared and pr.base is $base: set work.branch to branch:$base or worktree, or pr.base to $shared" >&2
  exit 1
  ;;

local-hold)
  [ $# -eq 2 ] && [ -n "$1" ] && [ -n "$2" ] || usage
  hold=$(local_hold_label "$1") || exit 1
  [ -n "$hold" ] || exit 0
  inspect_hold "$2"
  case $? in
    0) exit 0 ;;
    3) printf 'work-loop: held: %s\n' "$2" >&2; exit 3 ;;
    *) printf 'work-loop: unreadable opening labels: %s\n' "$2" >&2; exit 1 ;;
  esac
  ;;

local-revision)
  [ $# -eq 4 ] && [ -n "$1" ] && [ -n "$2" ] && [ -n "$3" ] && [ -n "$4" ] || usage
  main=$1 f=$2
  tmp=$(mktemp -d) || exit 1
  revision=$(local_revision "$3" "$4")
  status=$?
  rm -rf "$tmp"
  [ "$status" -eq 0 ] || { printf 'work-loop: cannot verify the committed revision: %s\n' "$f" >&2; exit 1; }
  printf '%s\n' "$revision"
  ;;

append)
  f=${1-} read=${2-}
  [ $# -ge 2 ] && [ $# -le 3 ] && [ -n "$f" ] && [ -n "$read" ] || usage
  [ $# -eq 2 ] || [ -n "$3" ] || usage
  tmp=$(mktemp -d) || { echo "work-loop: no scratch directory, nothing written" >&2; exit 1; }
  stop() {
    rm -rf "$tmp"
    echo "work-loop: $2" >&2
    exit "$1"
  }
  # Files, not variables: a substitution drops the newlines a text ends with.
  { echo && cat; } > "$tmp/block" && last=$(tail -c 1 "$tmp/block") &&
    { [ -z "$last" ] || echo >> "$tmp/block"; } && text=$(cat "$tmp/block") ||
    stop 1 "the block could not be read, nothing written"
  [ -n "$text" ] || { rm -rf "$tmp"; usage; }
  # Raw bytes, never through git's filters: in a CRLF checkout a filtered hash is of text that
  # is not on disk.
  cp "$f" "$tmp/want" && seen=$(git hash-object --no-filters "$tmp/want") ||
    stop 1 "the issue file could not be read, nothing written"
  if [ $# -eq 3 ]; then
    case $f in /*) ;; *) f="$(pwd)/$f" ;; esac
    main=$(git -C "$(dirname "$f")" rev-parse --show-toplevel) && read=$(local_revision "$3" "$read") ||
      stop 1 "the issue's committed revision moved since it was read, nothing written"
  fi
  [ "$seen" = "$read" ] || stop 1 "the issue file moved since it was read, nothing written"
  cat "$tmp/block" >> "$tmp/want" && after=$(git hash-object --no-filters "$tmp/want") ||
    stop 1 "no scratch copy to check the append against, nothing written"
  # The file is opened for appending and never rewritten, so a line somebody saves after the
  # comparison stays where they put it.
  cat "$tmp/block" >> "$f" || stop 3 "the append failed and may have left part of the block: report it"
  cmp -s "$tmp/want" "$f"
  case $? in
  0) ;;
  1) stop 3 "text landed beside the block, or the block is not whole: report it" ;;
  *) stop 3 "the append could not be read back: report it" ;;
  esac
  rm -rf "$tmp"
  printf '%s\n' "$after"
  ;;

unedited)
  main=${1-} f=${2-} after=${3-} before=${4-}
  [ $# -ge 2 ] && [ $# -le 4 ] && [ -n "$main" ] && [ -n "$f" ] || usage
  # Under the store lock, before the file is written. `before` is left out only where `stale-brief`
  # named `after`: it has compared the text above the append with HEAD itself.
  edited() {
    echo "work-loop: $1, so nothing may be written to it: $f" >&2
    exit 1
  }
  raw() { git -C "$main" hash-object --no-filters "$@"; }
  rel=$(git -C "$main" ls-files -z --full-name -- ":(literal)$f" | tr -d '\0')
  [ -n "$rel" ] || edited "the issue file is not committed"
  state=$(git -C "$main" status --porcelain -- ":(top,literal)$rel") || edited "the issue file could not be compared with HEAD"
  [ -z "$after" ] || [ "$(raw "$f")" = "$after" ] || edited "the issue file moved since the append"
  case $state in
  '') exit 0 ;;
  ' M '*) [ -n "$after" ] || edited "the issue file carries an uncommitted edit" ;;
  *) edited "the issue file carries a staged edit or is gone" ;;
  esac
  [ -z "$before" ] || [ "$(git -C "$main" cat-file --filters "HEAD:$rel" | raw --stdin)" = "$before" ] ||
    edited "the issue file carried an uncommitted edit before the append"
  ;;

unclaim)
  main=${1-} f=${2-} after=${3-} msg=${4-}
  [ $# -eq 4 ] && [ -n "$main" ] && [ -n "$f" ] && [ -n "$after" ] && [ -n "$msg" ] || usage
  # Under the store lock, on pr.base, after the append and its read-back. $main is the tracker's
  # tree, $f the issue file, $after its raw hash right after the append's read-back
  # (`git hash-object --no-filters "$f"`), $msg the commit message.
  # The commit is HEAD's copy with the claim's state line dropped, built in a scratch index so
  # nothing else staged rides along; the working copy loses the same line and keeps the append.
  # A staged copy of the issue, or a working copy that moved, is a maintainer's: either one stops
  # the release before anything is written, and one that moves while the commit runs is kept.
  unclaimed=
  new=
  # NUL-terminated, so a path git would display quoted (`core.quotePath`) is the path itself; literal,
  # so a store such as `issues[1]/` never matches the `issues1/` beside it.
  rel=$(git -C "$main" ls-files -z --full-name -- ":(literal)$f" | tr -d '\0')
  tmp=$(mktemp -d) || { echo "no scratch directory, so the claim was not taken back — the issue still carries refining; report it" >&2; exit 1; }
  drop='NR == 1 && /^---\r?$/ { fm = 1; print; next }
    fm && /^---\r?$/ { fm = 0; print; next }
    fm && $0 ~ ("^state:[ \t]*[\"" q "]?refining[\"" q "]?[ \t]*\r?$") { n++; next }
    { print }
    END { exit n != 1 }'
  # awk ends its last line with a newline; a file that ended without one keeps ending without it.
  unstate() {
    awk -v q="'" "$drop" "$1" > "$2" && last=$(tail -c 1 "$1") &&
      { [ -z "$last" ] || { size=$(wc -c < "$2") && head -c "$((size - 1))" "$2" > "$2.t" && mv "$2.t" "$2"; }; }
  }
  # The whole index entry: mode, blob, stage and the assume-unchanged / skip-worktree tag.
  staged() { git -C "$main" ls-files -z -v -s --full-name -- ":(top,literal)$rel" | tr -d '\0'; }
  # The permission bits as `ls` prints them; the scratch file took them from the working copy.
  perm() { bits=$(ls -ld "$1") && printf '%.10s' "$bits"; }
  if [ -n "$rel" ] && cp "$f" "$tmp/seen" &&
    [ "$(git -C "$main" hash-object --no-filters "$tmp/seen")" = "$after" ] &&
    head=$(git -C "$main" rev-parse "HEAD:$rel") &&
    mode=$(git -C "$main" ls-tree HEAD -- ":(top,literal)$rel" | cut -d' ' -f1) &&
    [ "$(staged)" = "$(printf 'H %s %s 0\t%s' "$mode" "$head" "$rel")" ] &&
    git -C "$main" cat-file blob "$head" > "$tmp/head" &&
    unstate "$tmp/head" "$tmp/committed" && unstate "$tmp/seen" "$tmp/working" &&
    # Beside the issue so the rename stays on one filesystem; a copy of it so its mode carries over.
    new=$(mktemp "$f.XXXXXX") && cp -p "$f" "$new" && cat "$tmp/working" > "$new" &&
    released=$(git -C "$main" hash-object --no-filters "$new") &&
    blob=$(git -C "$main" hash-object -w --no-filters "$tmp/committed") &&
    GIT_INDEX_FILE="$tmp/index" git -C "$main" read-tree HEAD &&
    GIT_INDEX_FILE="$tmp/index" git -C "$main" update-index --cacheinfo "$mode,$blob,$rel" &&
    # git can fail after the commit is made, so a failure is settled by what HEAD holds.
    { GIT_INDEX_FILE="$tmp/index" git -C "$main" commit -q -m "$msg" >&2 ||
      [ "$(git -C "$main" rev-parse "HEAD:$rel")" = "$blob" ]; }; then
    # Re-checked after the commit, whose hooks can run for as long as they like.
    if [ "$(staged)" = "$(printf 'H %s %s 0\t%s' "$mode" "$head" "$rel")" ] &&
      git -C "$main" update-index --cacheinfo "$mode,$blob,$rel" &&
      [ "$(git -C "$main" hash-object --no-filters "$f")" = "$after" ] &&
      now=$(perm "$f") && was=$(perm "$new") && [ "$now" = "$was" ] && mv "$new" "$f"; then
      new=
      unclaimed=$released
    else
      echo "the claim was taken back in a commit, but the issue's staged or working copy changed meanwhile, or could not be updated, and was left as it is; report it" >&2
    fi
  else
    echo "the claim was not taken back — the issue still carries refining; report it" >&2
  fi
  [ -z "$new" ] || rm -f "$new"
  rm -rf "$tmp"
  [ -n "$unclaimed" ] || exit 1
  printf '%s\n' "$unclaimed"
  ;;

stale-brief)
  main=${1-} f=${2-}
  [ $# -eq 2 ] && [ -n "$main" ] && [ -n "$f" ] || usage
  # $main is the tracker's tree, $f the issue file that carries `state: 'refining'`.
  unread() {
    [ -z "$tmp" ] || rm -rf "$tmp"
    echo "work-loop: the claim could not be judged: $1" >&2
    exit 1
  }
  answer() {
    rm -rf "$tmp"
    printf '%s\n' "$1"
    exit 0
  }
  # A check that says no leaves the claim to a human; one that could not run (above 1) says nothing.
  holds() {
    "$@"
    case $? in 0) ;; 1) answer human ;; *) unread "$1 failed" ;; esac
  }
  # One object of the repository into a scratch file. One that is not there is a no.
  object() {
    id=$(git -C "$main" rev-parse -q --verify "$1")
    case $? in 0) ;; 1) answer human ;; *) unread "$1" ;; esac
    git -C "$main" cat-file blob "$id" > "$2" || unread "$1"
  }
  tmp=
  tmp=$(mktemp -d) || unread "no scratch directory"
  # One copy, judged and hashed, so an edit saved meanwhile is in neither.
  cp "$f" "$tmp/seen" && seen=$(git -C "$main" hash-object --no-filters "$tmp/seen") || unread "$f"
  git -C "$main" ls-files -z --full-name -- ":(literal)$f" > "$tmp/rel" && rel=$(tr -d '\0' < "$tmp/rel") ||
    unread "the path of $f"
  [ -n "$rel" ] || answer human
  tip=$(git -C "$main" rev-parse --verify HEAD) || unread "the store tip"
  hold=$(local_hold_label "$main") || unread "the hold configuration"
  if [ -n "$hold" ]; then
    object "$tip:$rel" "$tmp/head"
    inspect_hold "$tmp/head"
    case $? in 0) ;; 3) answer held ;; *) answer human ;; esac
    commits=$(git -C "$main" log --first-parent --format=%H "$tip" -- ":(top,literal)$rel") ||
      unread "the history of $rel"
    for claim in $commits; do
      hold_edit "$claim^1" "$claim" || break
      claim=
    done
  else
    claim=$(git -C "$main" log -1 --format=%H "$tip" -- ":(top,literal)$rel") || unread "the history of $rel"
  fi
  [ -n "$claim" ] || answer human
  checkout=$claim
  if [ -n "$hold" ]; then
    hold_history "$claim" "$tip" || answer human
    checkout=$tip
  fi
  day=$(git -C "$main" log -1 --format=%cs "$claim") && [ -n "$day" ] || unread "the date of $claim"
  refining="^state:[[:space:]]*[\"']?refining[\"']?[[:space:]]*$(printf '\r')?\$"
  frontmatter='/^---\r?$/ { if (++d == 2) exit } d == 1'
  # What a claim may replace: no state (absent, empty or null), or awaitingApproval on a second pass.
  from='NR == 1 && /^---\r?$/ { fm = 1; next }
    fm && /^---\r?$/ { exit }
    fm && /^state:/ { n++; v = $0; sub(/^state:[ \t]*/, "", v); sub(/[ \t]*\r?$/, "", v)
      if (v != "" && v != "null" && v != q q && v != "\"\"" && v != "awaitingApproval" &&
        v != q "awaitingApproval" q && v != "\"awaitingApproval\"") bad = 1 }
    END { exit bad || n > 1 }'
  nostate='NR == 1 && /^---\r?$/ { fm = 1; print; next }
    fm && /^---\r?$/ { fm = 0; print; next }
    fm && /^state:/ { next }
    { print }'
  # Whole blocks only: a dated header, a blank line, entries; a question `- **OQ-<n>** — …` with
  # options `  - **<letter>** — …`, at least two, one of them `(recommended)` after its letter.
  # The header picks the grammar: under `Open questions (consensus refine-issue pass, …)` every
  # question ends `(disputed)`, or `(open on both sides)` and then closes with one `  - Found: …`
  # line, and recommends nothing, and that marker is not its text; under any other header a
  # question's last words are its own.
  # Blocks apart by one blank line; the last line ends the file. CRLF lines read as LF.
  whole='function done() { return !q || (o >= 2 && (c ? r == 0 && f == (c == 2) : r == 1)) }
    { sub(/\r$/, "") }
    NR == 1 { if ($0 != "") bad = 1; s = 1; next }
    s == 1 { if (match($0, /^(Decided|Open questions) \(.*[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9].*\):$/) &&
        match($0, /[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]/) && substr($0, RSTART, 10) >= day) {
        s = 2; q = ($0 ~ /^Open/); k = ($0 ~ /^Open questions \(consensus refine-issue pass, /); n = 0
      } else bad = 1
      next }
    s == 2 { if ($0 != "") bad = 1; s = 3; next }
    $0 == "" { if (!n || !done()) bad = 1; s = 1; next }
    /^- / { if (n && !done()) bad = 1; if (q && $0 !~ /^- \*\*OQ-[0-9]+\*\* — .*[^ \t]/) bad = 1
      if ($0 !~ /^- .*[^ \t]/) bad = 1
      n++; o = 0; r = 0; f = 0
      c = !k ? 0 : $0 ~ / \(disputed\)$/ ? 1 : $0 ~ / \(open on both sides\)$/ ? 2 : 0; if (k && !c) bad = 1
      t = $0; sub(/^- \*\*OQ-[0-9]+\*\* —/, "", t); if (c) sub(/ \((disputed|open on both sides)\)$/, "", t); if (t !~ /[^ \t]/) bad = 1; next }
    /^  - Found: / { if (!n || c != 2 || f || $0 !~ /^  - Found: .*[^ \t]/) bad = 1; f = 1; next }
    /^  - / { if (!n || f) bad = 1; if (q && $0 !~ /^  - \*\*[a-z]\*\*( \(recommended\))? — .*[^ \t]/) bad = 1
      if ($0 !~ /^  - .*[^ \t]/) bad = 1
      o++; if ($0 ~ /^  - \*\*[a-z]\*\* \(recommended\)/) r++; next }
    { bad = 1 }
    END { exit bad || s != 3 || !n || !done() }'
  # One meaning per answer: no `OQ-<n>` on two question entries, no letter on two options of one
  # question, the claimed body's entries counted with the appended ones. An entry is the question
  # line with an option before the next question line, so a bullet that only mentions an id is none
  # and ends none. Code fences and headers are not read on purpose; the two limits that leaves are
  # stated in refine-issue's recipe for this tracker.
  unique='{ sub(/\r$/, "") }
    /^- \*\*OQ-[0-9]+\*\* — .*[^ \t]/ { o = 0; match($0, /^- \*\*OQ-[0-9]+\*\*/); id = substr($0, 1, RLENGTH); next }
    id != "" && /^  - \*\*[a-z]\*\*( \(recommended\))? — .*[^ \t]/ { if (!o++ && seen[id]++) bad = 1; if (seen[id, substr($0, 7, 1)]++) bad = 1 }
    END { exit bad }'
  # The claim is the commit that took the file from a state a claim may replace to refining, touched
  # no other path and changed nothing else, the file's mode included. Compare the last byte as well
  # as the files because awk adds a final newline.
  git -C "$main" diff-tree --no-commit-id -r --name-only -z "$claim" > "$tmp/paths" &&
    git -C "$main" diff-tree --no-commit-id -r --raw "$claim" > "$tmp/raw" &&
    printf '%s\0' "$rel" > "$tmp/path" || unread "what $claim changed"
  holds cmp -s "$tmp/path" "$tmp/paths"
  holds awk '{ exit substr($1, 2) != $2 }' "$tmp/raw"
  object "$claim:$rel" "$tmp/claimed"
  object "$claim^:$rel" "$tmp/before"
  awk "$frontmatter" "$tmp/claimed" > "$tmp/frontmatter" &&
    awk "$nostate" "$tmp/claimed" > "$tmp/claimed.body" && awk "$nostate" "$tmp/before" > "$tmp/before.body" &&
    tail -c 1 "$tmp/claimed" > "$tmp/claimed.last" && tail -c 1 "$tmp/before" > "$tmp/before.last" &&
    git -C "$main" cat-file --filters "$checkout:$rel" > "$tmp/checkout" && size=$(wc -c < "$tmp/checkout") &&
    head -c "$((size))" "$tmp/seen" > "$tmp/kept" && tail -c +"$((size + 1))" "$tmp/seen" > "$tmp/added" &&
    tail -c 1 "$tmp/seen" > "$tmp/last" && echo > "$tmp/newline" || unread "the revision of $claim"
  holds grep -Eq "$refining" "$tmp/frontmatter"
  holds awk -v q="'" "$from" "$tmp/before"
  holds cmp -s "$tmp/claimed.body" "$tmp/before.body"
  holds cmp -s "$tmp/claimed.last" "$tmp/before.last"
  holds awk "$unique" "$tmp/checkout" "$tmp/added"
  holds cmp -s "$tmp/kept" "$tmp/checkout"
  [ -s "$tmp/added" ] || answer none
  holds cmp -s "$tmp/last" "$tmp/newline"
  holds awk -v day="$day" "$whole" "$tmp/added"
  answer "stored $seen"
  ;;

*) usage ;;
esac
