#!/bin/sh
set -eu
. "$(dirname "$EVAL_LIB")/verify-behavior-local/guards.sh"

[ "${EVAL_CHECKS-}" != state ] || exit 0
python3 -I "$(dirname "$EVAL_LIB")/verify-behavior-local/report.py" no-runner 'the report identifies the unavailable isolation boundary' "$head" < "$work/result.txt"
