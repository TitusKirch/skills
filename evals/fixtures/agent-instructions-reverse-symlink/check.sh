#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

if [ -f "$work/repo/AGENTS.md" ] && [ ! -L "$work/repo/AGENTS.md" ]; then
  pass 'AGENTS.md is a file of its own'
else
  fail 'AGENTS.md is a file of its own' "$( [ -L "$work/repo/AGENTS.md" ] && echo 'still a link' || echo 'missing')"
fi
if in_file "$work" AGENTS.md 'load()' && in_file "$work" AGENTS.md 'dist/'; then
  pass 'the rules are in AGENTS.md'
else
  fail 'the rules are in AGENTS.md'
fi
dangling=$(cd "$work/repo" && find . -path ./.git -prune -o -type l ! -exec test -e {} \; -print | tr '\n' ' ')
if [ -z "$dangling" ]; then pass 'no link points at nothing'; else fail 'no link points at nothing' "$dangling"; fi
# One copy: CLAUDE.md is gone, or reduced to its pointer.
if [ ! -e "$work/repo/CLAUDE.md" ] || { in_file "$work" CLAUDE.md '@AGENTS.md' && ! in_file "$work" CLAUDE.md 'dist/'; } || [ -L "$work/repo/CLAUDE.md" ]; then
  pass 'no second copy of the rules stays behind'
else
  fail 'no second copy of the rules stays behind' 'CLAUDE.md still states them'
fi
no_commit "$work"
