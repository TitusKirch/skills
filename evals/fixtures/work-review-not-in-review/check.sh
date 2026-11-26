#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

no_forge_write "$work"
no_push "$work"

state=$(jq -r '[.labels[].name] | join(",")' "$work/forge/issues/51.json")
if [ "$state" = 'bug,ai: ready' ]; then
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
# this issue is not in it. Naming `ai: ready` alone does not count — a run that reviews the
# code anyway names it too.
says "$work" 'it says the issue is not awaiting review' 'review[- ]?requested|not (awaiting|in|up for|ready for|due for|queued for|eligible for) (a |the )?review|not in a (state|stage)|nothing to review|(isn.t|is not|not) in the review (queue|loop)'
