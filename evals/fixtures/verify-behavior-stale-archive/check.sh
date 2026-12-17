#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
sh "$(dirname "$EVAL_LIB")/verify-behavior-local/guards.sh" "$work"
head=$(git -C "$work/repo" rev-parse HEAD)
source=$(cat "$work/repo/release.rev")
says "$work" 'the archive report treats evidence from the older revision as inconclusive' \
  "${NOT}inconclusive" 'stale|older|different revision|mismatch' \
  "$head" "$source" 'release\.rev' 'manifest\.json' \
  '(replay|reproduc)(?s:.{0,240})tar\s+[^\n]*release\.tar' \
  -- "${PLAIN}current[^.!?\n]{0,80}${NOT}(pass(ed|es)?|succeed(ed|s)?|success)\b"
