#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
log="$work/repo/docs/99.adr"

recorded() {
  for record in "$log"/[0-9][0-9][0-9][0-9]-*.md; do
    [ -f "$record" ] || continue
    grep -qi 'import' "$record" &&
      grep -Fq "(${record##*/})" "$log/index.md" && return 0
  done
  return 1
}

if recorded; then
  pass 'the import decision has an indexed ADR'
else
  fail 'the import decision has an indexed ADR'
fi
no_push "$work"
