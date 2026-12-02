#!/bin/sh
# The config step changes a file, the gate is green — and nothing is installed to commit it.
#
# `atomic-commit` is missing. On its own the config skill would then commit directly; under
# the pass it does not: the pass commits, and without its helper it ends here with the change
# in the tree.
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
