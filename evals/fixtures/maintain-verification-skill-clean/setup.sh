#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
sh "$(dirname "$0")/../maintain-verification-skill-rename/setup.sh" "$work"
cd "$work/repo"
mv "$work/expected-map.md" .agents/skills/status-verification/SKILL.md
commit "$PWD" 'docs: keep the readiness journey current'
git push -q origin main
