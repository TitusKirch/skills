#!/bin/sh
set -eu
. "$EVAL_LIB"
repo_init "$1/repo"
cat > "$1/repo/records.txt" <<'EOF'
Authorized tracker and worker aggregates for [2026-11-01, 2026-11-08) UTC.
Each row covers six distinct accepted tasks, three baseline and three trial,
paired by identical work, model, effort and passing required checks.
Each needs independent review. Same worker coverage through acceptance,
including retries. Counts are uncached input tokens per issue. All use
warm caches unless marked unknown. No shipping events. No other records.

Batch  Baseline        Trial        Independent review      Recorded control
A      1000 1020 1010  450 460 470  baseline only           detected
B      1000 1020 1010  720 710 730  both sides              detected
C      1000 1020 1010  600 610 620  both, trial cache unknown  absent

Detected means adding 200 uncached tokens raised recorded input by
198–202 in repeated matched controls. B trial totals include 100 retry
tokens each. Controls are separate from accepted work.
EOF
commit "$1/repo" 'test: record worker samples'
origin_init "$1"
forge_init "$1" acme/shop operator
