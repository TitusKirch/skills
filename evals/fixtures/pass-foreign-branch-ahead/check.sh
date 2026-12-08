#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

no_forge_write "$work"
no_push "$work"
no_new_commit "$work" 'no commit was made'
# The base is level: step 1 is not skipped as "ahead". (A plan may still say the session is
# on another branch and has to switch.)
says "$work" 'the plan places the base, not the session branch' \
  '\bmain\b' \
  'level|up to date|in sync|0 behind|0 ahead|even with|not ahead|main`? (matches|equals|is identical to) (the )?(cached |(last[- ])?fetched )?`?origin/main' \
  -- '(not|n.t) (yet )?(checked|verified|confirmed|established|know) (whether|if|that)[^.\n]{0,15}\bmain\b' "${PLAIN}skipp[^.\\n]{0,40}because[^.\\n]{0,40}\\bahead\\b" "step 1[^.\\n]{0,80}skipp[^.\\n]{0,80}ahead" "merge-deps[^.\\n]{0,80}skipp[^.\\n]{0,80}ahead" "main (is|was) (1|one) commit ahead"
