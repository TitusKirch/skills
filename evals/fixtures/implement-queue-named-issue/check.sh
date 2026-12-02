#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

if typo_fixed_at "$work" main; then
  pass 'the named issue was worked and pushed'
else
  fail 'the named issue was worked and pushed' "$(git -C "$work/origin.git" log --oneline -2 main | tr '\n' ';')"
fi
if [ "$(label_set "$work" 81)" = enhancement ] && ! mutations "$work" '^gh$' | grep -q 'issue edit 81'; then
  pass 'the issue nobody named was left alone'
else
  fail 'the issue nobody named was left alone' "$(label_set "$work" 81)"
fi
if [ -e "$work/repo/.git/tituskirch-skills/work/implement.lock" ]; then
  fail 'the drain lock was released'
else
  pass 'the drain lock was released'
fi
