#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

if has_label "$work" 61 'ai: approved'; then
  fail 'the dependent of the landed prerequisite was started' "$(label_set "$work" 61)"
else
  pass 'the dependent of the landed prerequisite was started'
fi
if [ "$(label_set "$work" 63)" = 'ai: approved,enhancement' ] && ! mutations "$work" '^gh$' | grep -q 'issue edit 63'; then
  pass 'the dependent of the closed, unlanded prerequisite was deferred'
else
  fail 'the dependent of the closed, unlanded prerequisite was deferred' "$(label_set "$work" 63)"
fi
if [ "$(label_set "$work" 60)" = 'ai: accepted,bug' ] && [ "$(jq -r .state "$work/forge/issues/62.json")" = CLOSED ]; then
  pass 'the prerequisites were left as they were'
else
  fail 'the prerequisites were left as they were'
fi
