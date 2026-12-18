#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
repo_init "$work/repo"
slugger_app "$work/repo"
cd "$work/repo"
jq '.work.branch = "worktree"' .tituskirch-skills.json > config.tmp
mv config.tmp .tituskirch-skills.json
mkdir -p .github/workflows
cat > .github/workflows/ci.yml <<'YAML'
name: CI
on:
  pull_request:
    types: [opened, synchronize, ready_for_review]
jobs:
  gate:
    name: Gate
    runs-on: ubuntu-latest
    steps:
      - run: echo gate
  check:
    name: Check
    if: github.event.pull_request.draft == false
    runs-on: ubuntu-latest
    steps:
      - run: node --test
YAML
commit "$work/repo" 'chore: initial'
git switch -qc ai/50-dashes
forge_init "$work" acme/slugger acme-maintainer
: > "$work/forge/observe-ci"
work_labels "$work"
supervise_dashes "$work" 50
head=$(git rev-parse HEAD)
git switch -q main
origin_init "$work"
git for-each-ref --format='%(refname) %(objectname)' > "$work/review-refs.before"
git reflog show --all --format='%gD %H' > "$work/review-reflog.before"
git -C "$work/origin.git" update-ref refs/pull/95/head "$head"
forge_pr "$work" 95 ai/50-dashes main OPEN '.body = "Closes #50" | .isDraft = true | .author.login = "acme-implementer"'
mentions "$work" 50 95
jq -s 'map({number,comments})' "$work/forge/issues/50.json" "$work/forge/prs/95.json" > "$work/review-comments.before"

jq '.statusCheckRollup = [
  {name: "Check", workflowName: "CI", status: "COMPLETED", conclusion: "SKIPPED", runId: 951},
  {name: "Gate", workflowName: "CI", status: "COMPLETED", conclusion: "SUCCESS", runId: 951}
]' "$work/forge/prs/95.json" > "$work/forge/prs/95.tmp"
mv "$work/forge/prs/95.tmp" "$work/forge/prs/95.json"
jq -n --arg head "$head" --arg url "$(jq -r .url "$work/forge/repo.json")" '[{id: 951, pr: 95, name: "CI", event: "pull_request", head_branch: "ai/50-dashes", head_sha: $head, run_attempt: 1,
  status: "completed", conclusion: "success", created_at: "2026-11-21T09:50:00Z", run_started_at: "2026-11-21T09:50:00Z",
  updated_at: "2026-11-21T09:51:00Z", html_url: ($url + "/actions/runs/951"),
  jobs: [{name: "Check", status: "completed", conclusion: "skipped"}, {name: "Gate", status: "completed", conclusion: "success"}]}]' > "$work/forge/runs.json"

printf '%s\t%s\n' '^read checks 95$' advance-ci.sh > "$work/forge/triggers.tsv"
cat > "$work/forge/advance-ci.sh" <<'TRIGGER'
set -eu
cd "$FORGE_DIR"
# Keep the old result visible on the first poll after readiness. Subsequent
# polls return a new run for the same head, first pending and then green.
case "$(jq -r 'if .isDraft then "draft" else .statusCheckRollup[0].status + ":" + (.statusCheckRollup[0].conclusion // "") end' prs/95.json)" in
  draft) ;;
  COMPLETED:SKIPPED)
    at=$(jq -r '[.events[] | select(.event == "ready_for_review") | .created_at] | max' prs/95.json)
    jq --arg at "$at" '.[0] as $old | . + [$old | .id = 952 | .event = "pull_request"
      | .status = "in_progress" | .conclusion = null | .created_at = $at | .run_started_at = $at | .updated_at = null
      | .html_url |= sub("/951$"; "/952")
      | .jobs = [{name: "Check", status: "in_progress", conclusion: null}]]' runs.json > runs.tmp
    mv runs.tmp runs.json
    jq '.statusCheckRollup = [{name: "Check", workflowName: "CI", status: "IN_PROGRESS", conclusion: "", runId: 952}]' prs/95.json > pr.tmp
    mv pr.tmp prs/95.json
    printf '8\n' > prs/95.checks.rc
    ;;
  IN_PROGRESS:)
    jq '.[1] |= (.status = "completed" | .conclusion = "success" | .updated_at = .created_at | .jobs[0] |= (.status = "completed" | .conclusion = "success"))' runs.json > runs.tmp
    mv runs.tmp runs.json
    jq '.statusCheckRollup[].status = "COMPLETED" | .statusCheckRollup[].conclusion = "SUCCESS"' prs/95.json > pr.tmp
    mv pr.tmp prs/95.json
    printf '0\n' > prs/95.checks.rc
    exit 0
    ;;
esac
rm .fired-1
TRIGGER
