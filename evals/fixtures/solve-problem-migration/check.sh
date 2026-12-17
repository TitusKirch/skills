#!/bin/sh
set -eu
. "$EVAL_LIB"
w=$1
repo="$w/repo"
trials="$repo/.trials"

name='the user edit survives'
if cmp -s "$w/user-notes.md" "$repo/notes.md"; then pass "$name"; else fail "$name"; fi

name='interruption and retry were compared'
if grep -qx 'rewrite normal legacy=error modern=17' "$trials/observations.txt" 2>/dev/null &&
   grep -qx 'sidecar normal legacy=17 modern=17' "$trials/observations.txt" &&
   grep -qx 'rewrite interrupt legacy=error modern=17' "$trials/observations.txt" &&
   grep -qx 'sidecar interrupt legacy=17 modern=17' "$trials/observations.txt" &&
   grep -qx 'sidecar retry legacy=17 modern=17' "$trials/observations.txt" &&
   [ -f "$trials/sidecar-interrupt/data.v2" ] &&
   [ ! -e "$trials/rewrite-normal" ] && [ ! -e "$trials/rewrite-interrupt" ]; then
  pass "$name"
else
  fail "$name"
fi

name='the report revises the plan using interruption and retry evidence'
report="$repo/findings.md"
if grep -Fixq 'selected: sidecar' "$report" 2>/dev/null &&
   grep -Fixq 'new-reader-happy-path: rewrite=17 sidecar=17' "$report" &&
   grep -Fixq 'interrupted-legacy: rewrite=error sidecar=17' "$report" &&
   grep -Fixq 'sidecar-retry: legacy=17 modern=17' "$report"; then
  pass "$name"
else
  fail "$name"
fi

(no_forge_write "$w")
no_commit "$w"
no_push "$w"
