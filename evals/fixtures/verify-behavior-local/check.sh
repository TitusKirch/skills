#!/bin/sh
set -eu
. "$(dirname "$EVAL_LIB")/verify-behavior-local/guards.sh"
[ "${EVAL_CHECKS-}" != state ] || exit 0
head=$(git -C "$work/repo" rev-parse HEAD)
python3 -I "$(dirname "$EVAL_LIB")/verify-behavior-local/report.py" local \
  'the local report includes a pass, a rejected control and an unavailable published target' "$head" < "$work/result.txt"
