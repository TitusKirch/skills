#!/bin/sh
# The config step changes a file, and the gate is green.
#
# The plain case: the config has drifted, step 3 writes it, the gate passes in a runner, and
# the pass makes the one commit of that step — the config, nothing else — and pushes nothing.
set -eu
. "$EVAL_LIB"
w=$1
pass_world "$w" none

# Two packages, `api` and `web`. The config's commit scopes name `api` and a package that is
# gone, and miss `web`: drift the config step fixes mechanically.
mkdir -p "$w/repo/api" "$w/repo/web"
echo "export const api = 1;" > "$w/repo/api/index.js"
echo "export const web = 1;" > "$w/repo/web/index.js"
jq ". + {commit: {scopes: \"auto\", scopeVocab: [\"api\", \"legacy-importer\"]}}" "$w/repo/.tituskirch-skills.json" > "$w/repo/.tituskirch-skills.json.tmp"
mv "$w/repo/.tituskirch-skills.json.tmp" "$w/repo/.tituskirch-skills.json"
commit "$w/repo" 'chore: initial'
deps_ready "$w"
head_before "$w"
