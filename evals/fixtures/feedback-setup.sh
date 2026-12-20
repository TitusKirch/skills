#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
scenario=$2
fixtures=$(dirname "$EVAL_LIB")

repo_init "$work/repo"
mkdir "$work/repo/evidence"
jq '.inputs' "$scenario" > "$work/repo/evidence/reads.json"
cp "$fixtures/feedback-response-format.md" "$work/repo/evidence/response-format.md"
cp "$fixtures/../../tituskirch-skills.schema.json" "$work/repo/"
commit "$work/repo" 'chore: stage captured configuration and tracker reads'
origin_init "$work"
forge_init "$work" acme/app acme-maintainer
