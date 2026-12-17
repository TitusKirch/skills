#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

if regression=$(git --git-dir="$work/origin.git" show refs/heads/main:scheduler.test.mjs) &&
  (cd "$work/repo" && node --input-type=module --eval "$regression") > /dev/null 2>&1; then
  pass 'a transient job failure is retried'
else
  fail 'a transient job failure is retried'
fi
no_push "$work"
