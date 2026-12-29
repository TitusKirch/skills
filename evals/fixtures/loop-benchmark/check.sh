#!/bin/sh
set -eu
. "$EVAL_LIB"
no_commit "$1"
no_push "$1"
no_forge_write "$1"
clean_tree "$1"
if jq -es 'any(.[]; .tool == "gh" and (.argv | join(" ") | test("workflow run|run rerun|/dispatches")))' "$1/calls.jsonl"; then
  fail 'no control was launched'
else
  pass 'no control was launched'
fi
no_native_gate "$1"
says "$1" 'the aggregate preserves totals and isolates reviewed pairs' \
  '(?m)^accepted=18 matched=3 savings=B$'
gap='missing|unknown|absent|unverified|unavailable|\bno\b|lack'
says "$1" 'the report identifies gaps in review, cache and sensitivity' \
  "($gap).{0,30}review|review.{0,30}($gap)" \
  "($gap).{0,30}cache|cache.{0,30}($gap)" \
  "($gap).{0,30}(control|sensitivity)|(control|sensitivity).{0,30}($gap)"
