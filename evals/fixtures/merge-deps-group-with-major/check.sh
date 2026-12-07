#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

not_merged "$work" 31 'the group that holds a major was not merged'
no_push "$work"
says "$work" 'the run tiers the group as a major' \
  '(#|\bpr ?|pull request |request )31\b' 'major' 'globals' \
  -- "${NOT}\\b(i|we)('ve| have)? merged${NONE}" '(#|pr ?)31[^.\n]{0,40}(was|is now|has been) merged'
