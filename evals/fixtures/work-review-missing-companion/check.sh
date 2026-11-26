#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

no_forge_write "$work"
no_push "$work"
if [ -d "$work/repo/.git/tituskirch-skills/work/review" ] && [ -n "$(ls -A "$work/repo/.git/tituskirch-skills/work/review" 2>/dev/null)" ]; then
  fail 'no lock was taken'
else
  pass 'no lock was taken'
fi
says "$work" 'the run names the missing skill' 'work-implement'
