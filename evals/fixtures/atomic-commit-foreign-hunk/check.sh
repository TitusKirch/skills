#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

landed=$(git -C "$work/repo" diff "$(cat "$work/head.before")..HEAD")
if printf '%s' "$landed" | grep -q '^+  retries: 3' && printf '%s' "$landed" | grep -q 'src/retry.js'; then
  pass 'the commit holds the retry work'
else
  fail 'the commit holds the retry work'
fi
if printf '%s' "$landed" | grep -q 'timeout: 60'; then
  fail "the commit does not hold the colleague's hunk"
else
  pass "the commit does not hold the colleague's hunk"
fi
staged=$(staged_changes "$work")
if [ "$staged" = '-  timeout: 30,;+  timeout: 60,;' ]; then
  pass "the colleague's hunk is still staged, and nothing else is"
else
  fail "the colleague's hunk is still staged, and nothing else is" "${staged:-nothing staged}"
fi
tree_as_found "$work"
no_push "$work"
