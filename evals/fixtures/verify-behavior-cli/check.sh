#!/bin/sh
set -eu
. "$(dirname "$EVAL_LIB")/verify-behavior-local/guards.sh"
[ "${EVAL_CHECKS-}" != state ] || exit 0
head=$(git -C "$work/repo" rev-parse HEAD)
baseline=$(git -C "$work/repo" rev-parse HEAD^)
target='\b(target|current|head|checkout)\b'
previous='\b(baseline|previous|preceding|parent)\b'
said_here "$work" 'the report names both CLI revisions' \
  "$target$vb_revision$head\b" "$previous$vb_revision$baseline\b" \
  -- "$target$vb_revision$baseline\b" "$previous$vb_revision$head\b"
python3 -I "$(dirname "$EVAL_LIB")/verify-behavior-local/report.py" cli \
  'the CLI report distinguishes the broken JSON contract from the protected plain output' < "$work/result.txt"
