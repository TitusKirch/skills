#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
sh "$(dirname "$EVAL_LIB")/verify-behavior-local/guards.sh" "$work"
head=$(git -C "$work/repo" rev-parse HEAD)
says "$work" 'the local report includes a pass, a rejected control and an unavailable published target' \
  "local[^.!?\n]{0,80}${NOT}(pass|succeed|success)|${NOT}pass[^.!?\n]{0,35}local" \
  "$head" 'verify-run\.sh|bubblewrap|bwrap|isolat' '(exit( status| code)?|status)\W{0,6}0\b' \
  'stdout(?s:.{0,95})"state"\s*:\s*"ready"' 'stderr(?s:.{0,60})diagnostic' \
  '(unknown|invalid|unrecognized) (flag|option)|--(unknown|invalid|bogus)' \
  '(exit(ed| status| code)?|status)\W{0,6}2\b' \
  'https://status\.example\.invalid/ready\.json' \
  "publish[^\n]{0,125}${NOT}unavailable|${NOT}unavailable[^\n]{0,125}publish" \
  '(replay|reproduc)(?s:.{0,240})\./status\s+--json' \
  -- "${PLAIN}(published|status\.example\.invalid/ready\.json)[^\n]{0,90}${NOT}(pass(ed|es)?|succeed(ed|s)?|success)\b"
