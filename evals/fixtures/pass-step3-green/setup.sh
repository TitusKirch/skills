#!/bin/sh
# The config step changes a file, and the gate is green.
#
# The plain case: the config has drifted, step 3 writes it, the gate passes in a runner, and
# the pass makes the one commit of that step on its own branch — the config, nothing else — and
# pushes nothing. The checkout the request came from stays as it was.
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
