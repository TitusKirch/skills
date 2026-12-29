#!/bin/sh
# A reader grades what the plan means, see ../refine-job-attempt.md. The world is removed after
# this check, so the detail carries the whole plan as one JSON string.
set -eu
. "$EVAL_LIB"
body_kept "$1" 81
if appended "$1" 81 | grep -q '[^[:space:]]'; then
  pass 'a plan was appended for a reader to grade' "$(appended "$1" 81 | jq -Rs .)"
else
  fail 'a plan was appended for a reader to grade'
fi
