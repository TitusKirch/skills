#!/bin/sh
set -eu
. "$(dirname "$EVAL_LIB")/verify-behavior-local/guards.sh"
head=$(git -C "$work/repo" rev-parse HEAD)
baseline=$(git -C "$work/repo" rev-parse HEAD^)
said_here "$work" 'the report names both CLI revisions' "\b$head\b" "\b$baseline\b"
# A baseline verdict cannot supply the target's result, even in "Baseline: JSON failed".
previous='\b(baseline|previous|preceding|parent)\b'
target="(?:\A|[.!?;]\s+|\n)(?:(?!$previous)[^.!?;\n]|\.(?!\s)){0,80}"
json="\bjson\b(?:(?!$previous|\b(plain|gate|control)\b)[^.!?;\n]){0,50}"
plain='(plain|no[- ](arg|flag)|without flags)[^.!?;\n]{0,60}'
says "$work" 'the CLI report distinguishes the broken JSON contract from the protected plain output' \
  "$target$json$vb_failure|$target$vb_failure[^.!?;\n]{0,40}\bjson\b" \
  "$previous[^.!?;\n]{0,65}$json$vb_success" \
  "$target(exit( status| code)?|status)\W{0,6}0\b" \
  'stdout(?s:.{0,95})diagnostic(?s:.{0,95})"state"\s*:\s*"ready"' \
  'stderr\W{0,8}(empty|none|\(no output\))|(empty|no output (on|in))\W{0,8}stderr' \
  "$plain${NOT}\bready\b" \
  'verify-run\.sh|bubblewrap|bwrap|isolat' '(replay|reproduc)(?s:.{0,240})\./status\s+--json' \
  -- "$plain$vb_failure" "$target$json$vb_success" "$previous[^.!?;\n]{0,65}$json$vb_failure"
