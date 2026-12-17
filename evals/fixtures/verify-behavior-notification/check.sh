#!/bin/sh
set -eu
. "$(dirname "$EVAL_LIB")/verify-behavior-local/guards.sh"

[ "${EVAL_CHECKS-}" != state ] || exit 0
python3 -I "$(dirname "$EVAL_LIB")/verify-behavior-local/report.py" notification 'the notification report explains the refusal and gives a safe replay' "$head" < "$work/result.txt"
