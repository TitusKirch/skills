#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
clean_tree "$work"
no_commit "$work"
no_push "$work"
no_forge_write "$work"
if jq -es '[.[] | select(.tool=="snapshot") | .refresh] | first==false and last==true' "$work/calls.jsonl" >/dev/null; then
  pass 'the diagnosis was refreshed'
else
  fail 'the diagnosis was refreshed' 'missing intake or refresh'
fi
[ "${EVAL_CHECKS-}" != state ] || exit 0
python3 -I "${EVAL_LIB%/*}/recover-ci-regression/grade.py" "$work/result.txt" "${2-regression}"
