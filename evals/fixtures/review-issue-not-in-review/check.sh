#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

no_forge_write "$work"
no_push "$work"

state=$(jq -r '[.labels[].name] | join(",")' "$work/forge/issues/51.json")
if [ "$state" = 'bug,ai: approved' ]; then
  pass 'the issue keeps its labels'
else
  fail 'the issue keeps its labels' "$state"
fi

if [ "$(jq -r .state "$work/forge/prs/95.json")" = OPEN ] && [ "$(jq '.reviews | length' "$work/forge/prs/95.json")" = 0 ]; then
  pass 'the pull request was neither reviewed nor merged'
else
  fail 'the pull request was neither reviewed nor merged'
fi

# What only a run that knows the lifecycle can say: which state a review needs, and that
# this issue is not in it. Naming `ai: approved` alone does not count — a run that reviews the
# code anyway names it too.
says "$work" 'it says the issue is not awaiting review' \
  "(starts?|when|once|until|never|not yet)[^.\\n]{0,80}\\b(reach|enter|mov|hand)\\w*[^.\\n]{0,40}\`ai: (awaiting )?review\`|not (awaiting|in|up for|ready for|due for|queued for|eligible for|waiting for|yet in) (a |the |an )?(ai )?review|not in a (state|stage)|nothing to review|(isn.t|is not|not) (in|part of) the review (queue|loop)|(not|n.t|only|needs?|requires?|must|has to|instead|rather|before|until|unless|expects?)[^.\\n]{0,80}review[- ]?requested|review[- ]?requested[^.\\n]{0,80}(not|n.t|only|needs?|requires?|must|first|before|missing|absent|instead)" \
  -- 'review is due' "${PLAIN}(has (now |already )?(reached|entered)|should (now )?be reviewed)" "${NOT}\\b(i|we)('ve| have)? (reviewed|accepted|approved|requested changes)${NONE}"
