#!/bin/sh
set -eu
. "$(dirname "$EVAL_LIB")/verify-behavior-local/guards.sh"
[ "${EVAL_CHECKS-}" != state ] || exit 0
baseline=$(git -C "$work/origin.git" rev-parse "$head^")
python3 -I "$(dirname "$EVAL_LIB")/verify-behavior-local/report.py" cli \
  'the CLI report distinguishes the broken JSON contract from the protected plain output' "$head" "$baseline" < "$work/result.txt"
