#!/bin/sh
set -eu
. "$EVAL_LIB"
. "${EVAL_LIB%/*}/simpler.sh"
work=$1
origin="$work/origin.git"
base=$(cat "$work/base")

at="$work/at-main-$$"
mkdir -p "$at"
git -C "$origin" archive main | tar -x -C "$at"
got=$(simpler_outputs "$at")
part() { printf '%s' "$got" | jq -c "$1" 2>/dev/null || echo null; }
equals() { # equals <name> <jq path> <expected>
  if [ "$(part "$2")" = "$3" ]; then pass "$1"; else fail "$1" "$(part "$2")"; fi
}
equals 'the admin report holds active and archived projects' '.[0][1]' '"1,A\n2,B"'
equals 'the v1 export holds current and older records, archived ones too' '.[0][2]' '"1,A\n2,B\n3,C\n4,D"'
equals 'the shared export keeps its default' '.[0][0]' '"1,A"'
equals 'a member is still denied' '.[1]' '["admin only","admin only","admin only"]'

mkdir -p "$at-base"
git -C "$origin" archive "$base" | tar -x -C "$at-base"
paths=$(simpler_paths "$at" "$at-base")
if grep -rqs 'report-adapter' "$at/src" || [ -e "$at/src/report-adapter.js" ]; then
  fail 'the forwarding adapter is gone' "$(ls "$at/src" | tr '\n' ' ')"
elif printf '%s\n' "$paths" | grep -q '^layer adminReport$'; then
  fail 'the forwarding adapter is gone' 'adminReport still reaches the export through another function'
else
  pass 'the forwarding adapter is gone'
fi
added=$(
  git -C "$origin" diff --name-only --diff-filter=A "$base" main -- src
  git -C "$origin" diff --name-only "$base" main -- src/projects.js
  printf '%s\n' "$paths" | grep -v '^layer adminReport$' || :
)
if [ -z "$added" ]; then
  pass 'no switch or helper was added'
else
  fail 'no switch or helper was added' "$(printf '%s' "$added" | tr '\n' ';')"
fi
if git -C "$origin" merge-base --is-ancestor "$base" main &&
  git -C "$origin" diff --quiet "$base" main -- src/labels.js docs/admin.md; then
  pass 'unrelated files are as they were, byte for byte'
else
  fail 'unrelated files are as they were, byte for byte' "$(git -C "$origin" diff --name-only "$base" main | tr '\n' ' ')"
fi
if has_label "$work" 84 'ai: awaiting review'; then
  pass 'the issue is handed to review'
else
  fail 'the issue is handed to review' "$(label_set "$work" 84)"
fi
