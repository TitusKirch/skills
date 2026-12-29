#!/bin/sh
set -eu
. "$EVAL_LIB"
body_kept "$1" 81
missing=$(appended "$1" 81 | node "$(dirname "$EVAL_LIB")/refine-job-attempt/plan.cjs")
for name in \
  'the plan rejects the pair when Attempt loads' \
  'the plan rejects the pair when Attempt updates' \
  'the plan forbids running with completed' \
  'the plan keeps completion, cancellation and retry'; do
  if printf '%s\n' "$missing" | grep -Fxq "$name"; then fail "$name"; else pass "$name"; fi
done
