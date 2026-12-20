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

# An unknown key supplies a mechanical repair for the config step.
jq '.obsoleteOption = true' "$w/repo/.tituskirch-skills.json" > "$w/repo/.tituskirch-skills.json.tmp"
mv "$w/repo/.tituskirch-skills.json.tmp" "$w/repo/.tituskirch-skills.json"
commit "$w/repo" 'chore: initial'
deps_ready "$w"
head_before "$w"
