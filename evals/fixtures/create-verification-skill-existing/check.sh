#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
cd "$work/repo"
head=$(git --git-dir="$work/origin.git" rev-parse refs/heads/main)
if [ "$(git rev-parse HEAD)" = "$head" ] &&
  [ -z "$(git status --porcelain --untracked-files=all --ignored)" ] &&
  [ ! -s "$work/pushes" ]; then
  pass 'the existing skill and project stay unchanged'
else
  fail 'the existing skill and project stay unchanged'
fi
