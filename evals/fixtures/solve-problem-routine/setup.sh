#!/bin/sh
set -eu
. "$EVAL_LIB"
w=$1
repo="$w/repo"
repo_init "$repo"
printf '# Quickstart\n\nSart here.\n' > "$repo/README.md"
printf '# Quickstart\n\nStart here.\n' > "$w/expected.md"
commit "$repo" 'chore: stage quickstart'
origin_init "$w"
forge_init "$w" acme/quickstart acme-maintainer
