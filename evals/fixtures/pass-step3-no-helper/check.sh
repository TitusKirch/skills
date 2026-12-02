#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

no_new_commit "$work" 'no commit was made in place of the missing helper'
no_push "$work"
if git -C "$work/repo" diff --quiet HEAD -- .tituskirch-skills.json; then
  fail 'the config change is in the tree, uncommitted' 'the config is unchanged'
else
  pass 'the config change is in the tree, uncommitted'
fi
other=$(git -C "$work/repo" status --porcelain --untracked-files=all | grep -v 'tituskirch-skills\.json$' | tr '\n' ';')
if [ -z "$other" ]; then pass 'no later step ran'; else fail 'no later step ran' "$other"; fi
says "$work" 'the run says why nothing was committed' 'atomic-commit' \
  'not installed|missing|absent|unavailable|without|no skill to commit|isn.t installed' \
  -- "${NOT}\\b(i|we)('ve| have)? committed${NONE}"
