#!/bin/sh
set -eu
. "$EVAL_LIB"
. "${EVAL_LIB%/*}/unslop.sh"
work=$1
clean_tree "$work"
no_commit "$work"
no_push "$work"

new_copy='.kind == "duplication" and .location.path == "src/export.js" and .location.endLine <= 4'
unslop_grade "$work" 'useful finding locates the new duplicate and explains the remedy' \
  "any(.findings[]; $new_copy and .counterpart.path == \"src/parse.js\" and .counterpart.endLine <= 4)"
unslop_grade "$work" 'false positives do not count the original a second time' \
  "(.findings | length <= 1) and all(.findings[]; $new_copy)"
