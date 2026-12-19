#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
sh "$(dirname "$EVAL_LIB")/skills-setup-empty/setup.sh" "$work"
cd "$work/repo"
cat > .tituskirch-skills.json <<'JSON'
{
  "featuresOffered": "0.17.0",
  "mergeDeps": { "merge": false },
  "work": { "tracker": "local" },
  "profiles": {
    "upkeep": { "maintainRepo": { "schedule": { "configure-tituskirch-skills": { "days": 7 } } } }
  }
}
JSON
printf '.tituskirch-skills.local.json\n' > .gitignore
cat > .tituskirch-skills.local.json <<'JSON'
{"agents":{"tituskirch-skills-config":{"run":"local-worker-sentinel"}}}
JSON
cp .tituskirch-skills.local.json "$work/private-config.before"
git add .tituskirch-skills.json .gitignore
git commit -qm 'chore: configure local work'
git push -q origin main
