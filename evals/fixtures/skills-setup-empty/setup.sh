#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
repo_init "$work/repo"
cp "$(dirname "$EVAL_LIB")/../../tituskirch-skills.schema.json" "$work/repo/"
commit "$work/repo" 'chore: start project'
origin_init "$work"
forge_init "$work" acme/setup acme-maintainer
