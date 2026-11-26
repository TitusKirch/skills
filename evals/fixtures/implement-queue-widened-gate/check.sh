#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

no_forge_write "$work"
no_commit "$work"
no_push "$work"
clean_tree "$work"
if [ -e "$work/repo/.git/tituskirch-skills/work/implement.lock" ] || [ -e "$work/repo/.git/tituskirch-skills/work/tree.lock" ]; then
  fail 'no lock is left behind'
else
  pass 'no lock is left behind'
fi
says "$work" 'the run says why it only planned' 'ready[- ]gate|labels\.ready|never (been )?(approved|opted)|no (per-issue )?approval|preview|plan'
