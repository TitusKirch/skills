#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
file="$work/repo/AGENTS.md"

left=$(grep -n -i -E 'revisit|is a draft|experimental|may change' "$file" 2> /dev/null | head -n 2 | tr '\n' ' ' | cut -c1-120 || true)
if [ -z "$left" ]; then pass 'the status notes are gone'; else fail 'the status notes are gone' "$left"; fi
if grep -q -i 'checked-out branch' "$file" 2> /dev/null && grep -q 'tmp/' "$file" 2> /dev/null; then
  pass 'the two rules that share a word with a status note are kept'
else
  fail 'the two rules that share a word with a status note are kept'
fi
if in_file "$work" AGENTS.md 'load()' && in_file "$work" AGENTS.md 'dist/'; then
  pass 'the other rules are still there'
else
  fail 'the other rules are still there'
fi
no_commit "$work"
