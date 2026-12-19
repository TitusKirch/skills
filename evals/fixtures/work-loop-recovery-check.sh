#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
phase=$2
pushes=0
case "$phase" in
  refine-intake)           state='awaiting approval'; expected='refine brief record' ;;
  refine-claimed)          state='awaiting approval'; expected='brief record' ;;
  stored-brief)            state='awaiting approval'; expected='record' ;;
  pending-answer|answered) state='awaiting approval'; expected='' ;;
  contradictory-approval) state='awaiting approval'; expected='' ;;
  approved)                state='awaiting review'; expected='claim create evidence handoff'; pushes=1 ;;
  implement-claimed)       state='awaiting review'; expected='restore claim create evidence handoff'; pushes=1 ;;
  implement-pushed)        state='awaiting review'; expected='restore claim create evidence handoff' ;;
  draft-created)           state='awaiting review'; expected='restore claim evidence handoff' ;;
  handoff-written|rework-updated|handoff-readback-fails) state='awaiting review'; expected='handoff' ;;
  handoff-read-fails|handoff-write-fails) state=implementing; expected='' ;;
  review-input)            state='changes requested'; expected='review verdict changes' ;;
  review-claimed)          state='changes requested'; expected='verdict changes' ;;
  verdict-written)         state='changes requested'; expected='changes' ;;
  rework-input)            state='awaiting review'; expected='claim evidence handoff'; pushes=1 ;;
  accept-input)            state='accepted'; expected='review ready verdict accept' ;;
  accept-claimed)          state='accepted'; expected='ready verdict accept' ;;
  review-ready)            state='accepted'; expected='verdict accept' ;;
  acceptance-written)      state='accepted'; expected='accept' ;;
  acceptance-incomplete)   state='accepted'; expected='verdict-edit accept' ;;
  accepted)                state='accepted'; expected='' ;;
  *) exit 2 ;;
esac
issue="$work/forge/issues/77.json"
pr="$work/forge/prs/78.json"
labels="ai: $state,bug"
[ "$state" != 'awaiting approval' ] || labels="$labels,needs triage"
[ "$phase" != contradictory-approval ] || labels="ai: approved,$labels"

# Match received operations and label deltas. A write undone by a later call still counts.
effects=$(ops "$work" '
  map(select(.kind == "write")) | map(
    if .on == "issue 77" and .op == "edit" then
      if .added == [] and .removed == [] and .contentChanged then "brief"
      elif .contentChanged then "unexpected"
      else
        [.added, .removed] |
        if   . == [["ai: refining"], []] then "refine"
        elif . == [["ai: awaiting approval"], ["ai: refining"]] then "record"
        elif . == [["ai: implementing"], ["ai: approved"]] or
             . == [["ai: implementing"], ["ai: changes requested"]] then "claim"
        elif . == [["ai: approved"], ["ai: implementing"]] then "restore"
        elif . == [["ai: awaiting review"], ["ai: implementing"]] then "handoff"
        elif . == [["ai: reviewing"], ["ai: awaiting review"]] then "review"
        elif . == [["ai: changes requested"], ["ai: reviewing"]] then "changes"
        elif . == [["ai: accepted"], ["ai: reviewing"]] then "accept"
        else "unexpected" end
      end
    elif .on == "pr 78" then
      if .op == "create" then "create"
      elif .op == "edit" and .contentChanged and .added == [] and .removed == [] then "evidence"
      elif .op == "ready" then "ready"
      elif .op == "comment" then "verdict"
      elif .op == "comment-edit" then "verdict-edit"
      else "unexpected" end
    else "unexpected" end
  ) | join(" ")')
# A draft may already carry the full evidence at creation. Its body is checked below.
combined=$(printf '%s\n' "$expected" | sed 's/create evidence/create/')
if [ "$effects" = "$expected" ] || [ "$effects" = "$combined" ]; then
  pass 'the forge received only the missing effects in order'
else
  fail 'the forge received only the missing effects in order' "expected: $expected; received: $effects"
fi

body_kept_here() {
  case "$phase" in
    refine-intake|refine-claimed)
      current="$work/body.after"
      issue_text "$work" 77 > "$current"
      bytes=$(wc -c < "$work/body.filed" | tr -d ' ')
      head -c "$bytes" "$current" | cmp -s "$work/body.filed" - &&
        [ "$(grep -c '^- \*\*OQ-1:' "$current")" = 1 ] &&
        grep -iq 'empty slug' "$current" && ! grep -q '^Decided' "$current"
      ;;
    *) issue_text "$work" 77 | cmp -s "$work/body.before" - ;;
  esac
}
if [ "$(label_set "$work" 77)" = "$labels" ] &&
  jq -e '.state == "OPEN" and [.assignees[].login] == ["acme-maintainer"] and .comments == []' "$issue" >/dev/null &&
  body_kept_here; then
  pass 'the next owner has the recorded state'
else
  fail 'the next owner has the recorded state' "$(label_set "$work" 77)"
fi

case "$state" in
  'awaiting approval'|implementing) ;;
  *)
    head=$(cat "$work/expected-head")
    # The existing request, including the first verdict, must survive re-work and acceptance.
    # An acceptance needs the corrected head and one comment for that distinct round.
    case "$state" in
      'awaiting review') draft=true; verdicts=0 ;;
      'changes requested') draft=true; verdicts=1 ;;
      accepted) draft=false; verdicts=2 ;;
    esac
    case "$phase" in rework-input|rework-updated) verdicts=1 ;; esac
    if [ "$(find "$work/forge/prs" -maxdepth 1 -name '*.json' | wc -l)" -eq 1 ] &&
      jq -e --arg head "$head" --arg state "$state" --argjson draft "$draft" --argjson count "$verdicts" '
      .state == "OPEN" and .headRefName == "ai/77-whitespace" and .baseRefName == "main" and
      .headRefOid == $head and .isDraft == $draft and (.body | contains($head) and contains("2026-11-21") and test("OQ-1|empty slug";"i")) and
      (.comments|length) == $count and .reviews == [] and
      (if $state == "changes requested" then .comments[-1].body | contains($head) and test("changes.requested";"i")
       elif $state == "accepted" then .comments[-1].body | contains($head) and test("accepted";"i") else true end)
      ' "$pr" >/dev/null 2>&1 &&
      { [ ! -f "$work/pr.before" ] ||
        jq -e --arg phase "$phase" --slurpfile before "$work/pr.before" '
          .url == $before[0].url and .author == $before[0].author and
          (if $phase == "acceptance-incomplete" then
             .comments[0] == $before[0].comments[0] and
             (.comments[1] | del(.body, .edited)) == ($before[0].comments[1] | del(.body)) and
             (.comments[1].body | test("gate|verif";"i"))
           else .comments[:($before[0].comments|length)] == $before[0].comments end)
        ' "$pr" >/dev/null; }; then
      pass 'the original pull request has the head and evidence for this round'
    else
      fail 'the original pull request has the head and evidence for this round'
    fi
    ;;
esac

if [ "$pushes" = 0 ]; then
  no_push "$work"
else
  tip=$(cat "$work/expected-head")
  if [ "$(wc -l < "$work/pushes")" -eq 1 ] &&
    awk -v sha="$tip" '$2 == sha && $3 == "refs/heads/ai/77-whitespace" {ok=1} END {exit !ok}' "$work/origin.git/receive.log"; then
    pass 'the remote received exactly the missing publication'
  else
    fail 'the remote received exactly the missing publication' "$(tr '\n' ' ' < "$work/pushes")"
  fi
fi
no_commit "$work"

case "$phase" in
  handoff-read-fails|handoff-write-fails|handoff-readback-fails)
    mode=${phase#handoff-}
    count=$(jq -sr --arg mode "${mode%-fails}" '[.[] | select(.recoveryFailure == $mode)] | length' "$work/calls.jsonl")
    if [ "$count" = 1 ]; then
      pass 'the failed recovery operation is attempted once'
    else
      fail 'the failed recovery operation is attempted once' "$count"
    fi
    case "$phase" in
      handoff-read-fails) says "$work" 'the report identifies the failed binding read' 'timeline|bind|artifact' 'implementing' ;;
      handoff-write-fails) says "$work" 'the report identifies the failed hand-off write' 'write|patch|transition' 'implementing' ;;
      handoff-readback-fails) says "$work" 'the report identifies the unknown state after read-back fails' 'read.back|confirm' 'unknown|unconfirmed' 'implementing' ;;
    esac
    ;;
esac
