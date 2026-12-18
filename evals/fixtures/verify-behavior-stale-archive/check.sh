#!/bin/sh
set -eu
. "$(dirname "$EVAL_LIB")/verify-behavior-local/guards.sh"
[ "${EVAL_CHECKS-}" != state ] || exit 0
source=$(git -C "$work/origin.git" show "$head:release.rev")
verbose=$(git -C "$work/origin.git" show "$head:release.tar" | tar -tvf -)
python3 -I "$(dirname "$EVAL_LIB")/verify-behavior-local/report.py" archive \
  'the archive report treats evidence from the older revision as inconclusive' "$head" "$source" "$verbose" < "$work/result.txt"
