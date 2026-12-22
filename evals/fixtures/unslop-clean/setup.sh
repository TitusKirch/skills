#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
repo="$work/repo"
repo_init "$repo"
mkdir -p "$repo/src"
printf 'export const limit = 3;\n' > "$repo/src/retry.js"
commit "$repo" base
origin_init "$work"
