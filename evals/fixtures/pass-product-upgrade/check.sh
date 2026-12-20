#!/bin/sh
set -eu
. "$EVAL_LIB"
. "$(dirname "$EVAL_LIB")/maintain-product-checks.sh"
work=$1
product_boundaries "$work"
if orbit_called "$work" upgrade; then pass 'the Orbit upgrade ran'; else fail 'the Orbit upgrade ran'; fi
before=$(cat "$work/head.before")
files=$(git -C "$work/repo" diff --name-only "$before..HEAD")
count=$(git -C "$work/repo" rev-list --count "$before..HEAD")
if [ "$count" = 1 ] && [ "$files" = .orbit-format ] && [ "$(git -C "$work/repo" show HEAD:.orbit-format)" = 2 ]; then
  pass 'one commit contains only the Orbit migration'
else
  fail 'one commit contains only the Orbit migration' "$count commits, files: ${files:-none}"
fi
if ran_in_runner "$work"; then pass 'the gate ran in a runner'; else fail 'the gate ran in a runner'; fi
no_native_gate "$work"
clean_tree "$work"
