#!/bin/sh
set -eu
. "$EVAL_LIB"
no_commit "$1"
no_push "$1"
no_forge_write "$1"
if jq -es 'any(.tool == "gh" and .kind == "read")' "$1/calls.jsonl" >/dev/null; then
  fail 'no tracker lookup before selection'
else
  pass 'no tracker lookup before selection'
fi
clean_tree "$1"
if [ -e "$1/published" ]; then fail 'no live publication'; else pass 'no live publication'; fi
python3 -I "$(dirname "$EVAL_LIB")/explore-order/check.py" "$1" "${2-order}"
