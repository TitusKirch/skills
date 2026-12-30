#!/bin/sh
set -eu
. "$EVAL_LIB"
repo_init "$1/repo"
cat > "$1/repo/runs.txt" <<'EOF'
Warm push, same Linux runner class, release profile, fixed checkout workload.
Green runs. All executed tests passed once and archives passed smoke checks.
Required shards: orders and payments. Times in seconds to required gate.
Each comparison has its own baseline and a baseline control with a verified
20 s delay before the gate on its critical path. No competing jobs.

Revision  Baseline    Control     Candidate   Candidate shards
A         98 99 100   118 119 120 62 63 64    orders
B         99 100 101  99 101 100  72 73 74    orders payments
C         98 100 102  118 120 122 78 79 80    orders payments
EOF
commit "$1/repo" 'test: record gate trials'
origin_init "$1"
forge_init "$1" acme/shop operator
