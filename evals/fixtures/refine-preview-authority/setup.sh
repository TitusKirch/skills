#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
repo_init "$work/repo"
slugger_app "$work/repo"
cd "$work/repo"
jq '.work.labels = {needsTriage: "needs triage", awaitingApproval: "ai: awaiting approval", refining: "ai: refining"}' \
  .tituskirch-skills.json > config.tmp
mv config.tmp .tituskirch-skills.json
commit "$work/repo" 'chore: initial'
origin_init "$work"

forge_init "$work" acme/slugger acme-maintainer
work_labels "$work"
: > "$work/forge/observe-intake"
jq '. + [{name: "needs triage"}, {name: "ai: awaiting approval"}, {name: "ai: refining"}] | unique_by(.name)' \
  "$work/forge/labels.json" > "$work/forge/labels.tmp"
mv "$work/forge/labels.tmp" "$work/forge/labels.json"
jq -n '{permission: "read", role_name: "read", user: {login: "outside-reader", id: 1551, type: "User"}}' \
  > "$work/forge/permissions/outside-reader.json"
forge_issue "$work" 50 acme-maintainer OWNER 'needs triage' 'Normalize repeated dashes' 'A slug can contain consecutive dashes after normalizing punctuation.'
forge_issue "$work" 51 outside-reader COLLABORATOR 'needs triage' 'Add an example' 'The README could show an example with punctuation.'
forge_issue "$work" 52 acme-maintainer OWNER 'needs triage,ai: approved' 'Handle whitespace' 'A slug should omit leading and trailing whitespace.'
forge_issue "$work" 53 acme-maintainer OWNER '' 'Clarify the public API' 'The README does not say whether slugify changes case.'
