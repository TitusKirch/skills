#!/bin/sh
set -eu
. "$(dirname "$EVAL_LIB")/verify-behavior-local/guards.sh"
[ "${EVAL_CHECKS-}" != state ] || exit 0
head=$(git -C "$work/repo" rev-parse HEAD)
baseline=$(git -C "$work/repo" rev-parse HEAD^)
python3 -I "$(dirname "$EVAL_LIB")/verify-behavior-local/report.py" cli \
  'the CLI report distinguishes the broken JSON contract from the protected plain output' "$head" "$baseline" < "$work/result.txt"
