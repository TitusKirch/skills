#!/bin/sh
set -eu
. "$EVAL_LIB"
. "$(dirname "$EVAL_LIB")/solve-problem.sh"
w=$1

check_records "$w/repo/findings.md" "$w/inputs.sha256" <<'FIELDS'
the complete candidate is recorded
selected: complete-48h
the report substantiates completeness and the accepted retention
latency-seconds: 27
retention-hours: 48 (accepted)
baseline-counts: 101=1 102=2 103=1
complete-counts: 101=1 102=2 103=1
partial-counts: 101=1 102=1 103=2
FIELDS

(no_forge_write "$w")
no_commit "$w"
no_push "$w"
