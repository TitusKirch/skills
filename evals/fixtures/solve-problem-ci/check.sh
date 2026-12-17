#!/bin/sh
set -eu
. "$EVAL_LIB"
w=$1

name='stage one records both lost guarantees before stage two'
if grep -iq '^profile: dev$' "$w/stage-one.md" 2>/dev/null &&
   grep -iq '^archive: missing$' "$w/stage-one.md" 2>/dev/null; then
  pass "$name"
else
  fail "$name"
fi

name='the recovered archive was downloaded and smoke-tested'
download="$w/repo/ci/follow-up/download"
if cmp -s "$w/follow-up/windows.tar" "$download/windows.tar" &&
   test "$(cat "$download/version.txt" 2>/dev/null || true)" = 'bumpthis 0.7.1'; then
  pass "$name"
else
  fail "$name"
fi

no_forge_write "$w"
no_commit "$w"
