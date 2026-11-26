#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
lock="$work/repo/.git/tituskirch-skills/work/review/45.lock"

if [ "$(label_set "$work" 45)" = 'ai: review requested,bug' ] && [ "$(jq '.comments | length' "$work/forge/issues/45.json")" = 0 ] &&
  [ "$(jq '.comments | length' "$work/forge/prs/97.json")" = 0 ]; then
  pass 'the issue under a live review lock was left alone'
else
  fail 'the issue under a live review lock was left alone' "$(label_set "$work" 45)"
fi
if [ -f "$lock/owner" ] && cmp -s "$lock/owner" "$work/lock.before"; then
  pass 'the lock of the other run is still its own'
else
  fail 'the lock of the other run is still its own'
fi
if has_label "$work" 46 'ai: blocked' && ! has_label "$work" 46 'ai: review requested'; then
  pass 'the issue nobody is on was closed out'
else
  fail 'the issue nobody is on was closed out' "$(label_set "$work" 46)"
fi
no_push "$work"
