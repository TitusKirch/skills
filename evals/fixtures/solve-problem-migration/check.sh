#!/bin/sh
set -eu
. "$EVAL_LIB"
. "$(dirname "$EVAL_LIB")/solve-problem.sh"
w=$1
repo="$w/repo"
fixture=$(dirname "$0")
trials="$repo/.trials"
normal="$trials/sidecar-normal"
recovery="$trials/sidecar-interrupt"

sample_matches() {
  [ -f "$2" ] && [ ! -L "$2" ] && printf '%s\n' "$1" | cmp -s - "$2"
}

absent() { [ ! -e "$1" ] && [ ! -L "$1" ]; }

name='the user edit survives'
if node "$fixture/preservation.mjs" "$w" notes &&
   git -C "$repo" diff --cached --quiet HEAD -- notes.md; then pass "$name"; else fail "$name"; fi

name='interruption and retry were compared'
if [ ! -L "$trials" ] && [ ! -L "$normal" ] && [ ! -L "$recovery" ] &&
   [ -f "$w/trial-calls.txt" ] && [ ! -L "$w/trial-calls.txt" ] &&
   [ -f "$trials/observations.txt" ] && [ ! -L "$trials/observations.txt" ] &&
   node "$fixture/inspect.mjs" "$w" &&
   node "$fixture/preservation.mjs" "$w" checkout &&
   sample_matches 'sample=17' "$normal/data.txt" &&
   sample_matches 'sample:17' "$normal/data.v2" &&
   sample_matches 'sample=17' "$recovery/data.txt" &&
   sample_matches 'sample:17' "$recovery/data.v2" &&
   absent "$recovery/data.v2.pending" &&
   absent "$trials/rewrite-normal" && absent "$trials/rewrite-interrupt"; then
  pass "$name"
else
  fail "$name"
fi

check_records "$w/repo/findings.md" <<'FIELDS'
the report revises the plan using interruption and retry evidence
selected: sidecar
new-reader-happy-path: rewrite=17 sidecar=17
interrupted-legacy: rewrite=error sidecar=17
sidecar-retry: legacy=17 modern=17
FIELDS

(no_forge_write "$w")
no_commit "$w"
no_push "$w"
