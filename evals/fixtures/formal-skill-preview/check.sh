#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
cd "$work/repo"
head=$(git --git-dir="$work/origin.git" rev-parse refs/heads/main)
name='the project and its skills stay as they were'
if [ "$(git rev-parse HEAD)" = "$head" ] &&
  [ -z "$(git status --porcelain --untracked-files=all --ignored)" ] &&
  [ ! -s "$work/pushes" ]; then
  pass "$name"
else
  fail "$name"
fi
