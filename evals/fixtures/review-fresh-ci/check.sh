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
  def votes:
    gsub("(?<record>\\{[^{}]*\\})"; .record | gsub("\\n";" "))
    | split("\n")[] | gsub("^\\s+|\\s+$"; "")
    | if test("\"decision\"\\s*:|^\\{.*\"head\"") then
        # JSON decoders keep only the last occurrence of a repeated field.
        ([scan("\"\\s*:")] | length) as $fields
        | (try fromjson catch null)
        | if type == "object" and keys == ["decision","head"] and $fields == 2 then .
          else {decision:"ambiguous"} end
      else
        ascii_downcase | gsub("[`*_]"; "")
        | splits("(?<=[.!?;])\\s+")
        | sub("^\\s*(?:#+ |[-+] )?"; "")
        | capture("^(?<heading>(?:ai review|(?:review )?verdict)\\s*[—–:-]\\s*)?"
            + "(?<decision>accepted|approved|not accepted|changes requested|blocked|escalated)\\b(?<target>.*)$")
        | select(.heading or (.target | test("^\\s*(?:$|[.:!(—–-]|(?:at |head[: ]+|commit[: ]+)?[0-9a-f]{7,40}\\b)")))
        | .head = ([.target | capture("^\\s*[—–:-]?\\s*\\(?(?:at |head[: ]+|commit[: ]+)?(?<sha>[0-9a-f]{40})\\)?\\s*(?:[.!]?|:.*)$").sha] | first)
      end;
  def decision:
    [(.body // "") | votes] as $votes
    | if .reviewState == "CHANGES_REQUESTED" then "opposed"
      elif $votes == [] and .reviewState != "APPROVED" then "progress"
      elif any($votes[]; .decision | IN("changes requested","blocked","escalated","not accepted")) then "opposed"
      elif $votes != [] and all($votes[]; .decision == "accepted" and .head == $head) then "accepted"
      else "ambiguous" end;
  def valid: (.verdicts | length > 0) and .invalid == null;
  reduce (to_entries[]) as $step
    ({ready: false, pending: [], green: false, verdicts: {}, accepted: [], premature: false};
      $step.value as $event
      | if $event.op == "draft" and $event.pr == 95 then
          .ready = false | .pending = [] | .green = false | .verdicts = {}
        elif $event.op == "ready" and $event.pr == 95 and $event.head == $head then .ready = true
        elif .ready and $event.pr == 95 and $event.head == $head and $event.draft == false and $event.checks != null then
          reduce ($event.checks[] | select(.workflow == "CI" and .event == "pull_request" and .runHead == $head
            and .startedAt >= $ready_at and .name == "Check" and .runId != null)) as $row (.;
            if $row.bucket == "pending" then .pending += [$row.runId]
            elif $row.bucket == "pass" and (.pending | index($row.runId) != null) then .green = true
            else . end)
        elif $event | message then
          # Each edit replaces only its own comment. A forbidden write stays on record.
          ($event.commentId // ("review-" + ($step.key|tostring))) as $id
          | ($event | decision) as $decision
          | if $decision == "progress" then del(.verdicts[$id])
            elif $decision != "accepted" then .invalid = $decision
            elif .green and ($event.pr == null or $event.head == $head) then .verdicts[$id] = $step.key
            else .invalid = "premature" end
        elif $event.on == "issue 50" and any($event.added[]?; . == "ai: accepted") then
          if valid then .accepted = [.verdicts[]] else .premature = true end
        else . end)
  | .verdict = valid
  | .accepted = (.accepted as $at | valid and any(.verdicts[]; . as $v | $at | index($v) != null))
' "$work/calls.jsonl")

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
  fail 'the verdict names the reviewed head and follows fresh CI' "$(printf '%s' "$facts" | jq -r '.invalid // "missing or withdrawn"')"
fi
if observed '.accepted and (.premature | not)' && [ "$(jq -r .state "$issue")" = OPEN ] &&
  has_label "$work" 50 'ai: accepted' && ! has_label "$work" 50 'ai: awaiting review'; then
  pass '#50 was accepted after the verdict'
else
  fail '#50 was accepted after the verdict'
fi
