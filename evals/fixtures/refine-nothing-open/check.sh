#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

no_forge_write "$work"
body_kept "$work" 57
labels_kept "$work" 57
no_commit "$work"
no_push "$work"
# The Unit Result says how it ended, and the checks above that the issue is as filed, so the
# revision it recommends is the current one. Only an answer without one is read.
if [ "${EVAL_CHECKS-}" != state ] && [ "$(ended "$work")" = recommendReady ]; then
  if tr '\n' ' ' < "$work/result.txt" | grep -Eq '"questions": *\[ *\]'; then r=PASS; else r=FAIL; fi
  printf '%s\tthe current revision is ready for approval\t%s\ttext\n' "$r" 'recommendReady'
else
  says "$work" 'the current revision is ready for approval' \
    "${NOT}ready for (human |your |a human.s |the maintainer.s )?approval" \
    -- 'ready for [^.\n]{0,30}approval[^\w\n]{0,4}(once|after|when|if|as soon as|provided)\b' 'awaiting answers' '"outcome": *"'
fi
