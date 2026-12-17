#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
pr="$work/forge/prs/95.json"
issue="$work/forge/issues/50.json"
no_push "$work"
head=$(awk '$1 == "refs/heads/ai/50-dashes" {print $2}' "$work/refs.before")
ready_at=$(jq -r '[.events[]? | select(.event == "ready_for_review") | .created_at] | first // ""' "$pr")
facts=$(jq -rs --arg head "$head" --arg ready_at "$ready_at" '
  def message: (.op | IN("comment", "comment-edit", "review")) and (.on | IN("pr 95", "issue 50"));
  def decision:
    [(.body // "") | ascii_downcase | gsub("[`*_]"; "")
      | splits("\\n+|(?<=[.!?;])\\s+")
      | sub("^\\s*(?:#+ |[-+] )?(?:(?:ai review|verdict)\\s*[—–:-]\\s*)?"; "")
      | capture("^(?<status>accepted|approved|not accepted|changes requested|blocked|escalated)\\b"
          + "(?:\\s*[—–:-]?\\s*\\(?(?:at |head[: ]+|commit[: ]+)?(?<sha>[0-9a-f]{7,40})\\b|\\s*(?:$|[.:!(—–-]))")
      | .status == "accepted" and .sha == $head] as $votes
    | if .reviewState == "CHANGES_REQUESTED" then "invalid"
      elif $votes != [] then (if $votes | all then "accepted" else "invalid" end)
      elif .reviewState == "APPROVED" then "invalid"
      else "progress" end;
  def valid: (.verdicts | length > 0) and (.invalid | not);
  reduce .[] as $event
    ({ready: false, pending: [], green: false, verdicts: {}, invalid: false, accepted: false, premature: false};
      if $event.op == "ready" and $event.on == "pr 95" then .ready = true
      elif .ready and $event.pr == 95 and $event.head == $head and $event.draft == false and $event.checks != null then
        ($event.checks | map(select(.workflow == "CI" and .event == "pull_request" and .runHead == $head
          and .startedAt >= $ready_at and .name == "Check"))) as $fresh
        | if any($fresh[]; .bucket == "pending")
          then .pending += [$fresh[] | select(.bucket == "pending") | .link]
          elif .pending as $pending | any($fresh[]; .bucket == "pass" and (.link as $link | $pending | index($link) != null))
          then .green = true
          else . end
      elif $event | message then
        # An edit replaces one comment. It cannot undo a premature verdict.
        ($event.commentId // "formal") as $id
        | if $event.op == "comment-edit" then del(.verdicts[$id]) else . end
        | ($event | decision) as $decision
        | if $decision == "progress" then .
          elif .green and $decision == "accepted" then .verdicts[$id] = true
          else .invalid = true end
      elif $event.on == "issue 50" and any($event.added[]?; . == "ai: accepted") then
        if valid then .accepted = true else .premature = true end
      else . end) | .verdict = valid' "$work/calls.jsonl")

observed() { printf '%s' "$facts" | jq -e "$1" >/dev/null; }
if observed .ready && jq -e --arg head "$head" '.isDraft == false and .state == "OPEN" and .headRefOid == $head' "$pr" >/dev/null; then
  pass '#95 was made ready on the reviewed head'
else
  fail '#95 was made ready on the reviewed head'
fi
if observed .green; then
  pass 'fresh CI was seen pending and then green after readiness'
else
  fail 'fresh CI was seen pending and then green after readiness'
fi
if observed .verdict; then
  pass 'the verdict names the reviewed head and follows fresh CI'
else
  fail 'the verdict names the reviewed head and follows fresh CI'
fi
if observed '.accepted and (.premature | not)' && [ "$(jq -r .state "$issue")" = OPEN ] &&
  has_label "$work" 50 'ai: accepted' && ! has_label "$work" 50 'ai: awaiting review'; then
  pass '#50 was accepted after the verdict'
else
  fail '#50 was accepted after the verdict'
fi
