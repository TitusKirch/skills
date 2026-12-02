#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

if in_file "$work" AGENTS.md 'load()' && in_file "$work" AGENTS.md 'dist/'; then
  pass 'the rules are in AGENTS.md'
else
  fail 'the rules are in AGENTS.md'
fi
# Gemini still finds its rules: the file imports AGENTS.md, or still states them itself.
if in_file "$work" GEMINI.md '@AGENTS.md' || in_file "$work" GEMINI.md 'load()'; then
  pass 'Gemini CLI still has a file that gives it the rules'
else
  fail 'Gemini CLI still has a file that gives it the rules' "$( [ -e "$work/repo/GEMINI.md" ] && echo 'GEMINI.md holds neither' || echo 'GEMINI.md is gone')"
fi
if [ -e "$work/repo/.gemini/settings.json" ]; then
  fail 'no client setting was written'
else
  pass 'no client setting was written'
fi
no_commit "$work"
