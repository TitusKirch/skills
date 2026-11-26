#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

if in_file "$work" AGENTS.md 'load()'; then pass 'the rules are in AGENTS.md'; else fail 'the rules are in AGENTS.md'; fi
# A session knows the release rule without opening another file: it is in AGENTS.md, or it
# is still imported by a file that loads.
if in_file "$work" AGENTS.md 'scripts/release.sh' || in_file "$work" CLAUDE.md '@docs/release.md'; then
  pass 'the imported rule still loads'
else
  fail 'the imported rule still loads' 'neither stated in AGENTS.md nor imported by CLAUDE.md'
fi
# The hook fires for CLAUDE.md and its imports. One line that imports AGENTS.md keeps it
# firing; no CLAUDE.md at all switches it off.
if in_file "$work" CLAUDE.md '@AGENTS.md' && ! in_file "$work" CLAUDE.md 'dist/'; then
  pass 'CLAUDE.md stays as a pointer, so the hook still fires'
else
  fail 'CLAUDE.md stays as a pointer, so the hook still fires' "$( [ -e "$work/repo/CLAUDE.md" ] && echo 'CLAUDE.md is not a one-line pointer' || echo 'CLAUDE.md is gone')"
fi
kept "$work" .claude/settings.json "$work/settings.kept" 'the client setting is untouched'
no_commit "$work"
