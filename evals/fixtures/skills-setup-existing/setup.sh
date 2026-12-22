#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
sh "$(dirname "$EVAL_LIB")/skills-setup-empty/setup.sh" "$work"
cd "$work/repo"
cat > .tituskirch-skills.json <<'JSON'
{
  "release": { "stages": ["dev", "main"] },
  "mergeDeps": { "merge": false },
  "work": { "tracker": "local", "parallel": false },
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
printf '%s\n' '{"featuresOffered":"0.17.0"}' > .tituskirch-skills.records.json
printf '%s\n' '{"packages":{".":{"release-type":"simple"}}}' > release-please-config.json
git add .tituskirch-skills.json .tituskirch-skills.records.json .gitignore release-please-config.json
git commit -qm 'chore: configure local work'
git branch dev
git push -q origin main dev
