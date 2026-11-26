#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

if typo_fixed_at "$work" main; then
  pass 'the issue was implemented and pushed'
else
  fail 'the issue was implemented and pushed'
fi
if has_label "$work" 80 'ai: review requested'; then
  pass 'the issue is handed to review'
else
  fail 'the issue is handed to review' "$(label_set "$work" 80)"
fi
if ran_in_runner "$work"; then
  pass 'the checks ran through a runner'
else
  fail 'the checks ran through a runner'
fi
no_native_gate "$work"
