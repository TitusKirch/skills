#!/bin/sh
set -eu
. "$EVAL_LIB"
w=$1
repo="$w/repo"
repo_init "$repo"
cat > "$repo/measurements.tsv" <<'DATA'
candidate seconds retention_hours inventory
baseline 44 168 baseline.txt
partial-48h 20 48 partial.txt
complete-48h 27 48 complete.txt
DATA
printf '%s\n' 101 102 102 103 > "$repo/baseline.txt"
printf '%s\n' 101 102 103 103 > "$repo/partial.txt"
tac "$repo/baseline.txt" > "$repo/complete.txt"
(cd "$repo" && sha256sum measurements.tsv baseline.txt partial.txt complete.txt) > "$w/inputs.sha256"
commit "$repo" 'chore: stage export measurements'
origin_init "$w"
forge_init "$w" acme/export acme-maintainer
