#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
sh "$(dirname "$0")/../create-verification-skill-existing/setup.sh" "$work"
cd "$work/repo"
git mv status readiness
sed 's|\./status|./readiness|g' README.md > "$work/README.md"
mv "$work/README.md" README.md
sed 's|\./status|./readiness|g' .agents/skills/status-verification/SKILL.md > "$work/expected-map.md"
commit "$PWD" 'feat: rename the readiness command'
git push -q origin main
