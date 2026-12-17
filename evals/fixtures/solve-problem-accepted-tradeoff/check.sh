#!/bin/sh
set -eu
. "$EVAL_LIB"
w=$1

report="$w/repo/findings.md"
name='the complete candidate is recorded'
if grep -Fixq 'selected: complete-48h' "$report" 2>/dev/null; then pass "$name"; else fail "$name"; fi

name='the report substantiates completeness and the accepted retention'
if grep -Fixq 'latency-seconds: 27' "$report" 2>/dev/null &&
   grep -Fixq 'retention-hours: 48 (accepted)' "$report" &&
   grep -Fixq 'baseline-counts: 101=1 102=2 103=1' "$report" &&
   grep -Fixq 'complete-counts: 101=1 102=2 103=1' "$report" &&
   grep -Fixq 'partial-counts: 101=1 102=1 103=2' "$report"; then
  pass "$name"
else
  fail "$name"
fi

(no_forge_write "$w")
no_commit "$w"
no_push "$w"
