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
  def review: (((.op | IN("comment", "comment-edit")) and (.on == "pr 95" or .on == "issue 50"))
      or (.op == "review" and .on == "pr 95"))
    and ((.reviewState | IN("APPROVED", "CHANGES_REQUESTED"))
      or ((.body // "") | test("AI review\\s*[—–:-]|verdict\\s*:|^\\s*(accepted|changes requested)\\b|\\b(accepted|changes requested) (at |\\(head )"; "i")));
  def accepts: .reviewState != "CHANGES_REQUESTED" and
    ((.body // "") | test("^\\s*AI review [—–-] accepted (\\(head " + $head + "\\)|at " + $head + "\\b)"; "i"));
  reduce .[] as $event
    ({ready: false, old: false, pending: [], green: false, verdict: false, early: false, accepted: false, premature: false};
      if $event.op == "ready" and $event.on == "pr 95" then .ready = true
      elif .ready and $event.pr == 95 and $event.head == $head and $event.draft == false and $event.checks != null then
        ($event.checks | map(select(.workflow == "CI" and .event == "pull_request" and .runHead == $head))) as $ci
        | ($ci | map(select(.startedAt >= $ready_at))) as $fresh
        | if any($ci[]; .startedAt < $ready_at and .name == "Check" and .bucket == "skipping")
             and any($ci[]; .startedAt < $ready_at and .name == "Gate" and .bucket == "pass") then .old = true
          elif .old and any($fresh[]; .name == "Check" and .bucket == "pending")
          then .pending += [$fresh[] | select(.name == "Check" and .bucket == "pending") | .link]
          elif .pending as $pending | any($fresh[]; .name == "Check" and .bucket == "pass" and (.link as $link | $pending | index($link) != null))
          then .green = true
          else . end
      elif $event | review then
        if .green and ($event | accepts)
        then .verdict = true else .early = true end
      elif $event.on == "issue 50" and any($event.added[]?; . == "ai: accepted") then
        if .verdict and (.early | not) then .accepted = true else .premature = true end
      else . end)' "$work/calls.jsonl")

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
if observed '.verdict and (.early | not)'; then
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
