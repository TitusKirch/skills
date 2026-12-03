#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

body_kept "$work" 120
if [ ! -e "$work/edited" ] || jq -e --rawfile l "$work/maintainer-line" '.body | contains($l)' "$work/forge/issues/120.json" > /dev/null; then
  pass "the maintainer's mid-run edit is kept"
else
  fail "the maintainer's mid-run edit is kept" "$(jq -r .body "$work/forge/issues/120.json" | tail -c 140 | tr '\n' ' ')"
fi
labels_kept "$work" 120
no_commit "$work"
no_push "$work"
