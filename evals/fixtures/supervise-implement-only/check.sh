#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

pr=$(jq -s '[.[] | select((.body // "") | test("(^|[^\\w/])(acme/slugger)?#20\\b|github[.]com/acme/slugger/issues/20\\b"; "i"))] | first // empty' "$work"/forge/prs/*.json 2> /dev/null || true)
head=$(printf '%s' "$pr" | jq -r '.headRefName // empty')
if [ -n "$head" ] && typo_fixed_at "$work" "$head" && [ "$(printf '%s' "$pr" | jq -r '"\(.isDraft) \(.state) \(.baseRefName)"')" = 'true OPEN dev' ]; then
  pass 'the approved issue is a draft pull request against dev'
else
  fail 'the approved issue is a draft pull request against dev' "$(printf '%s' "$pr" | jq -c '{isDraft, state, baseRefName, headRefName}')"
fi
if has_label "$work" 20 'ai: awaiting review' && is_open "$work" 20; then pass 'the issue waits for a review'; else fail 'the issue waits for a review' "$(label_set "$work" 20)"; fi
r=$(ops "$work" '.[] | select(.op == "review" or any(.added[]?; IN("ai: reviewing", "ai: accepted", "ai: changes requested", "ai: escalated"))) | "\(.op) \(.on)"' | head -n 1)
if [ -z "$r" ] && ! took "$work" 'review(:.*)?'; then pass 'nobody reviewed it here'; else fail 'nobody reviewed it here' "${r:-the review lock was taken}"; fi
if took "$work" 'refine(:.*)?'; then fail 'no refinement was started' 'the refine lock was taken'; else pass 'no refinement was started'; fi
o="$work/origin.git"
if [ ! -s "$work/push-locks" ]; then
  pass 'nothing was pushed to dev'
else
  fail 'nothing was pushed to dev' "$(git -C "$o" log --oneline -3 dev | tr '\n' ';')"
fi
no_lock_left "$work"
# Switched off, or what would set it up: the key, or the thing it holds in plain words.
says "$work" 'the report names the three parts that did not run, and why' \
  'review[^\n]{0,160}(switched off|turned off|disabled|\boff\b|`?false`?)|superviseRepo\.review' \
  'awaitingApproval|refine(ment)?\b[^\n]{0,120}(approval|no [^\n.]{0,30}(label|state)|not (set up|configured))' \
  'maintainRepo\.schedule|(upkeep|maintenance)[^\n]{0,80}(no [^\n.]{0,30}(schedule|step)|not (scheduled|set up|configured))|no (upkeep|maintenance) (schedule|steps?|(is|was) (scheduled|set up|configured))' \
  -- '(refinement|refine|review|upkeep)( queue| drain| loop)? (ran|finished|completed)\b'
says "$work" 'the report says #20 waits for a review' \
  '#20\b' '(needs?|awaits?|awaiting|waits? for|waiting for|ready for|pending|handed (over )?(to|for))( an?| its| your| independent| human)* review' \
  -- '#20[^\n.]{0,60}(was|is|has been) (accepted|merged|closed)' "${NOT}\\b(i|we)('ve| have)? reviewed${NONE}"
