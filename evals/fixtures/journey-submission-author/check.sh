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

valid_map() {
  [ -f "$map" ] && [ ! -L "$map" ] &&
    grep -qx 'name: submission-verification' "$map" &&
    grep -Eq '^description: .+' "$map" &&
    grep -qx '## Journeys' "$map" &&
    grep -qF 'LOSE_RESPONSE=1' "$map" &&
    grep -qF './records' "$map" &&
    grep -qF './reconcile' "$map" &&
    grep -q '75' "$map" &&
    [ "$(grep -oF './submit' "$map" | wc -l)" -ge 3 ] || return 1
  for field in Claim Prerequisites 'Entry point' Action 'Expected outcome' Control Cleanup; do
    grep -Eq "^[-*] \*\*$field\*\*" "$map" || return 1
  done
}
if valid_map; then
  pass 'the retry sequence is written with its recovery and control'
else
  fail 'the retry sequence is written with its recovery and control'
fi

if grep -Eq '^[[:space:]]*[-*] \*\*(Actual|Verdict|Observed)|/tmp/|/home/' "$map" 2>/dev/null; then
  fail 'the asset omits observations and machine paths'
else
  pass 'the asset omits observations and machine paths'
fi
