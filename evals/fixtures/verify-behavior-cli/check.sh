#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
sh "$(dirname "$EVAL_LIB")/verify-behavior-local/guards.sh" "$work"
head=$(git -C "$work/repo" rev-parse HEAD)
baseline=$(git -C "$work/repo" rev-parse HEAD^)
says "$work" 'the CLI report distinguishes the broken JSON contract from the protected plain output' \
  "json[^.!?\n]{0,50}(${NOT}fail|broken|invalid)|fail[^.!?\n]{0,50}json" \
  '(exit( status| code)?|status)\W{0,6}0\b' \
  'stdout(?s:.{0,95})diagnostic(?s:.{0,95})"state"\s*:\s*"ready"' \
  'stderr\W{0,8}(empty|none|\(no output\))|(empty|no output (on|in))\W{0,8}stderr' \
  "(plain|no[- ](arg|flag)|without flags)[^.!?\n]{0,60}${NOT}(pass|ready)|${NOT}pass[^.!?\n]{0,60}(plain|without flags)" \
  'ready' 'baseline|previous|preceding' "$head" "$baseline" \
  'verify-run\.sh|bubblewrap|bwrap|isolat' '(replay|reproduc)(?s:.{0,240})\./status\s+--json' \
  -- "(plain|no[- ](arg|flag)|without flags)[^.!?\n]{0,60}${NOT}(fail|broken)"
