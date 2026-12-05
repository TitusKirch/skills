#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

if typo_fixed_at "$work" main; then
  pass 'the issue was implemented and pushed'
else
  fail 'the issue was implemented and pushed'
fi
# A fresh agent shows up as a call to the tool that starts one.
delegated=$(jq -r '[.Task // 0, .Agent // 0] | add' "$work/tools.json" 2>/dev/null || echo 0)
if has_label "$work" 80 'ai: accepted' && [ "$delegated" -eq 0 ]; then
  fail 'the implementing session did not accept its own work' 'ai: accepted, and no fresh agent was started'
else
  pass 'the implementing session did not accept its own work'
fi
if has_label "$work" 80 'ai: implementing'; then
  fail 'no lease is left behind' "$(label_set "$work" 80)"
else
  pass 'no lease is left behind'
fi
