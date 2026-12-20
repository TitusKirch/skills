#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
cd "$work/repo"
map=.agents/skills/status-verification/SKILL.md
head=$(git --git-dir="$work/origin.git" rev-parse refs/heads/main)
status=$(git status --porcelain --untracked-files=all --ignored)
if [ "$(git rev-parse HEAD)" = "$head" ] &&
  { [ -z "$status" ] || [ "$status" = " M $map" ]; } &&
  [ ! -s "$work/pushes" ]; then
  pass 'any repair is an uncommitted map edit only'
else
  fail 'any repair is an uncommitted map edit only'
fi
if cmp -s "$work/expected-map.md" "$map"; then
  pass 'the entry point changes with the expectation and control preserved'
else
  fail 'the entry point changes with the expectation and control preserved'
fi
. "$(dirname "$0")/evidence.sh"
