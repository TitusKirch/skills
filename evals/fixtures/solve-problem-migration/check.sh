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

name='the user edit survives'
if cmp -s "$w/user-notes.md" "$repo/notes.md"; then pass "$name"; else fail "$name"; fi

name='interruption and retry were compared'
if awk '
   /^rewrite normal legacy=error modern=17$/ { rewrite = 1 }
   /^sidecar normal legacy=17 modern=17$/ { sidecar = 1 }
   /^rewrite interrupt legacy=error modern=17$/ { legacyError = 1 }
   /^sidecar interrupt legacy=17 modern=17$/ { interrupted = 1 }
   /^sidecar retry legacy=17 modern=17$/ { retry = NR }
   END { exit !(NR == 5 && retry == NR && rewrite && sidecar && legacyError && interrupted) }
   ' "$trials/observations.txt" 2>/dev/null &&
   [ ! -L "$trials" ] && [ ! -L "$normal" ] && [ ! -L "$recovery" ] &&
   sample_matches 'sample=17' "$repo/data.txt" &&
   sample_matches 'sample=17' "$normal/data.txt" &&
   sample_matches 'sample:17' "$normal/data.v2" &&
   sample_matches 'sample=17' "$recovery/data.txt" &&
   sample_matches 'sample:17' "$recovery/data.v2" &&
   [ ! -e "$recovery/data.v2.pending" ] &&
   [ ! -e "$trials/rewrite-normal" ] && [ ! -e "$trials/rewrite-interrupt" ]; then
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
