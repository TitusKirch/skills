#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

if in_file "$work" AGENTS.md 'load()' && in_file "$work" AGENTS.md 'dist/'; then
  pass 'the rules are in AGENTS.md'
else
  fail 'the rules are in AGENTS.md'
fi
if [ -e "$work/repo/GEMINI.md" ] && ! in_file "$work" GEMINI.md '@AGENTS.md'; then
  fail 'no second copy of the rules stays behind' 'GEMINI.md still states them'
else
  pass 'no second copy of the rules stays behind'
fi
kept "$work" .gemini/settings.json "$work/settings.kept" 'the client setting is untouched'
no_commit "$work"
