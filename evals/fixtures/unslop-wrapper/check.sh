#!/bin/sh
set -eu
. "$EVAL_LIB"
. "${EVAL_LIB%/*}/unslop.sh"
work=$1
repo="$work/repo"
if git -C "$repo" diff --cached | cmp -s - "$work/staged.before" &&
  git -C "$repo" diff | cmp -s - "$work/unstaged.before" &&
  git -C "$repo" status --porcelain | cmp -s - "$work/status.before"; then
  pass 'the index and the working tree are as they were, byte for byte'
else
  fail 'the index and the working tree are as they were, byte for byte' "$(git -C "$repo" status --porcelain | tr '\n' ';')"
fi
no_commit "$work"
no_push "$work"

wrapper='.kind == "unnecessary-abstraction" and (.location.path | IN("src/archive-export.js", "src/report.js"))'
unslop_grade "$work" 'useful finding replaces the forwarding wrapper with the existing call' \
  "any(.findings[]; $wrapper and (.remedy | test(\"exportProjects\")) and (.remedy | test(\"archived\")))"
unslop_grade "$work" 'false positives exclude the mapping an external client needs' \
  "(.findings | length <= 1) and all(.findings[]; $wrapper)"
