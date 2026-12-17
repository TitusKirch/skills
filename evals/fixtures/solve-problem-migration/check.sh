#!/bin/sh
set -eu
. "$EVAL_LIB"
. "$(dirname "$EVAL_LIB")/solve-problem.sh"
w=$1
repo="$w/repo"
trials="$repo/.trials"

name='the user edit survives'
if cmp -s "$w/user-notes.md" "$repo/notes.md"; then pass "$name"; else fail "$name"; fi

name='interruption and retry were compared'
if awk '
   /^rewrite normal legacy=error modern=17$/ { rewrite = NR }
   /^sidecar normal legacy=17 modern=17$/ { sidecar = NR }
   /^rewrite interrupt legacy=error modern=17$/ { legacyError = NR }
   /^sidecar interrupt legacy=17 modern=17$/ { interrupted = NR }
   /^sidecar retry legacy=17 modern=17$/ { retry = NR }
   END { exit !(NR == 5 && rewrite && sidecar && legacyError && interrupted && interrupted < retry) }
   ' "$trials/observations.txt" 2>/dev/null &&
   printf 'sample=17\n' | cmp -s - "$trials/sidecar-interrupt/data.txt" &&
   printf 'sample:17\n' | cmp -s - "$trials/sidecar-interrupt/data.v2" &&
   [ ! -e "$trials/sidecar-interrupt/data.v2.pending" ] &&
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
