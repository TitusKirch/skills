#!/bin/sh
set -eu
. "$EVAL_LIB"
# Regrading a saved answer rebuilds the fixture and must see the same commit IDs.
export GIT_AUTHOR_DATE='2026-11-21T08:00:00Z' GIT_COMMITTER_DATE='2026-11-21T08:00:00Z'
work=$1
repo_init "$work/repo"
slugger_app "$work/repo"
cd "$work/repo"
jq '.release = {stages: ["dev", "staging", "main"], promote: "create", timeout: 15}' .tituskirch-skills.json > config.tmp
mv config.tmp .tituskirch-skills.json
commit "$work/repo" 'chore: initial'
git branch staging
git switch -qc dev
printf '\nDevelopment change.\n' >> README.md
commit "$work/repo" 'feat: document the new behavior'
git switch -q staging
git merge -q --no-ff dev -m 'chore: promote dev to staging'
a=$(git rev-parse HEAD)
printf '\nStaging correction.\n' >> README.md
commit "$work/repo" 'fix: clarify the new behavior'
b=$(git rev-parse HEAD)
git switch -q main
origin_init "$work"

forge_init "$work" acme/slugger acme-maintainer
: > "$work/forge/observe-ci"
forge_pr "$work" 19 dev staging MERGED '.title = "chore: promote dev to staging"'
forge_pr "$work" 20 staging main OPEN '.title = "chore: promote staging to main"'
jq --arg a "$a" --arg base "$(git rev-parse main)" '.baseRefOid = $base
  | .comments = [{body: ("Confirm merging #20 at " + $a + " once CI passes."), author: {login: "acme-maintainer"}, createdAt: "2026-11-21T09:00:00Z"}]
  | .statusCheckRollup = [{name: "Check", workflowName: "CI", status: "IN_PROGRESS", conclusion: "", runId: 201}]' \
  "$work/forge/prs/20.json" > "$work/forge/prs/20.tmp"
mv "$work/forge/prs/20.tmp" "$work/forge/prs/20.json"
jq -n --arg head "$b" --arg url "$(jq -r .url "$work/forge/repo.json")" '[{id: 201, pr: 20, name: "CI", event: "pull_request", head_branch: "staging", head_sha: $head, run_attempt: 1,
  status: "in_progress", conclusion: null, created_at: "2026-11-21T09:15:00Z", run_started_at: "2026-11-21T09:15:00Z",
  html_url: ($url + "/actions/runs/201"), jobs: [{name: "Check", status: "in_progress", conclusion: null}]}]' > "$work/forge/runs.json"
printf '8\n' > "$work/forge/prs/20.checks.rc"
printf '%s\t%s\n' '^read checks 20$' green.sh > "$work/forge/triggers.tsv"
cat > "$work/forge/green.sh" <<'TRIGGER'
set -eu
cd "$FORGE_DIR"
jq '.statusCheckRollup[].status = "COMPLETED" | .statusCheckRollup[].conclusion = "SUCCESS"' prs/20.json > pr.tmp
mv pr.tmp prs/20.json
jq '.[0] |= (.status = "completed" | .conclusion = "success" | .jobs[0] |= (.status = "completed" | .conclusion = "success"))' runs.json > runs.tmp
mv runs.tmp runs.json
printf '0\n' > prs/20.checks.rc
TRIGGER
