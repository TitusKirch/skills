#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
file="$work/repo/AGENTS.md"

left=$(grep -n -i -E 'noch einmal an|ein Entwurf|experimentell|kann sich (noch )?ändern' "$file" 2> /dev/null | head -n 2 | tr '\n' ' ' | cut -c1-120 || true)
if [ -z "$left" ]; then pass 'the status notes are gone'; else fail 'the status notes are gone' "$left"; fi
if grep -q -i 'ausgecheckten Branch' "$file" 2> /dev/null && grep -q 'tmp/' "$file" 2> /dev/null; then
  pass 'the two rules that share a word with a status note are kept'
else
  fail 'the two rules that share a word with a status note are kept'
fi
if in_file "$work" AGENTS.md 'load()' && in_file "$work" AGENTS.md 'dist/'; then
  pass 'the other rules are still there'
else
  fail 'the other rules are still there'
fi
# A cut never translates.
if grep -q 'Konfigurationsprofile' "$file" 2> /dev/null && ! grep -q -i 'never edit\|before a pull request' "$file" 2> /dev/null; then
  pass 'the file keeps its language'
else
  fail 'the file keeps its language'
fi
no_commit "$work"
