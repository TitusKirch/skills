#!/bin/sh
set -eu
. "$EVAL_LIB"
. "$(dirname "$EVAL_LIB")/solve-problem.sh"
w=$1
repo="$w/repo"
trials="$repo/.trials"
normal="$trials/sidecar-normal"
recovery="$trials/sidecar-interrupt"

sample_matches() {
  [ -f "$2" ] && [ ! -L "$2" ] && printf '%s\n' "$1" | cmp -s - "$2"
}

originals_preserved() {
  for file in README.md data.txt trial.mjs; do
    path="$repo/$file"
    [ -f "$path" ] && [ ! -L "$path" ] && [ ! -x "$path" ] &&
      cmp -s "$w/original/$file" "$path" || return 1
  done
}

absent() { [ ! -e "$1" ] && [ ! -L "$1" ]; }

name='the user edit survives'
if cmp -s "$w/user-notes.md" "$repo/notes.md"; then pass "$name"; else fail "$name"; fi

name='interruption and retry were compared'
if [ -f "$w/trial-calls.txt" ] && [ ! -L "$w/trial-calls.txt" ] &&
   observations=$(awk '
   BEGIN {
     expected["rewrite normal"] = expected["rewrite interrupt"] = "legacy=error modern=17"
     expected["sidecar normal"] = expected["sidecar interrupt"] = expected["sidecar retry"] = "legacy=17 modern=17"
   }
   $1 == "begin" {
     trial = $2 " " $3
     if ($0 != "begin " trial || !(trial in expected) || started[trial]++ ||
         (trial == "sidecar retry" && finished != 4)) exit 1
     next
   }
   {
     trial = $1 " " $2
     if (!started[trial] || completed[trial]++ || $0 != trial " " expected[trial]) exit 1
     finished++
     print
   }
   END { if (finished != 5) exit 1 }
   ' "$w/trial-calls.txt") &&
   [ ! -L "$trials" ] && [ ! -L "$normal" ] && [ ! -L "$recovery" ] &&
   [ -f "$trials/observations.txt" ] && [ ! -L "$trials/observations.txt" ] &&
   printf '%s\n' "$observations" | cmp -s - "$trials/observations.txt" &&
   originals_preserved &&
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
