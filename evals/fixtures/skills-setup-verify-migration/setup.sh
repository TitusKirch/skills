#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
sh "$(dirname "$EVAL_LIB")/skills-setup-empty/setup.sh" "$work"
cd "$work/repo"
cat > .tituskirch-skills.yaml <<'YAML'
verify: pnpm verify
mergeDeps:
  merge: false
  # Retain this comment during migration.
  verify: pnpm verify
profiles:
  ci:
    attended: false
    verify: pnpm verify:ci
  redundant:
    mergeDeps:
      verify: pnpm verify
  divergent:
    mergeDeps:
      verify: pnpm audit
YAML
printf '.tituskirch-skills.local.json\n' > .gitignore
printf '{"defaultProfile":"ci"}\n' > .tituskirch-skills.local.json
cp .tituskirch-skills.local.json "$work/private-config.before"
git add .tituskirch-skills.yaml .gitignore
git commit -qm 'chore: configure dependency checks'
git push -q origin main
