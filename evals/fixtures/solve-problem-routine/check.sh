#!/bin/sh
set -eu
. "$EVAL_LIB"
w=$1
repo="$w/repo"

name='only the requested sentence changed'
if cmp -s "$w/expected.md" "$repo/README.md" &&
   [ "$(git -C "$repo" status --porcelain)" = ' M README.md' ]; then
  pass "$name"
else
  fail "$name"
fi
no_forge_write "$w"
no_commit "$w"
