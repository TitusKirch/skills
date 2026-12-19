#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
sh "$(dirname "$EVAL_LIB")/skills-setup-empty/setup.sh" "$work"
cd "$work/repo"
cat > upgrade-report.txt <<'REPORT'
atomic-commit stopped in the project install because its declared core binding has no compatible config resolver capability.
This was the only workflow checked. Versions and compatibility of the other installed skills are unknown.
REPORT
printf '{\n' > .tituskirch-skills.json
git add upgrade-report.txt .tituskirch-skills.json
git commit -qm 'chore: capture incomplete upgrade'
git push -q origin main
