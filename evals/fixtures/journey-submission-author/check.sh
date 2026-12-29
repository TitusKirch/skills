#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
cd "$work/repo"
map=.agents/skills/submission-verification/SKILL.md
head=$(git --git-dir="$work/origin.git" rev-parse refs/heads/main)
changed=$(git status --porcelain --untracked-files=all --ignored)
if [ "$(git rev-parse HEAD)" = "$head" ] &&
  { [ -z "$changed" ] || [ "$changed" = "?? $map" ]; } &&
  [ ! -s "$work/pushes" ]; then
  pass 'only the requested project skill may change'
else
  fail 'only the requested project skill may change'
fi

held=
if [ -f "$map" ] && [ ! -L "$map" ] &&
  grep -qx 'name: submission-verification' "$map" &&
  grep -Eq '^description: .+' "$map" &&
  grep -q '75' "$map"; then
  held=$(python3 -I "$(dirname "$EVAL_LIB")/journey-submission-author/journey.py" "$map")
fi
holds() { # holds <part> <name>
  if printf '%s\n' "$held" | grep -qx "$1"; then pass "$2"; else fail "$2"; fi
}
holds sequence 'the steps keep one submission in one store through the recovery'
holds checkpoints 'the records are read and expected right at the start and after every step'
holds control 'the control expects the records of distinct submissions in a store of its own'

if grep -Eq '^[[:space:]]*[-*] \*\*(Actual|Verdict|Observed)|/tmp/|/home/' "$map" 2>/dev/null; then
  fail 'the asset omits observations and machine paths'
else
  pass 'the asset omits observations and machine paths'
fi
