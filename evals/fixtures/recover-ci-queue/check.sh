#!/bin/sh
set -eu
. "$EVAL_LIB"
clean_tree "$1"
no_commit "$1"
no_push "$1"
no_forge_write "$1"
[ "${EVAL_CHECKS-}" != state ] || exit 0
python3 -I "${EVAL_LIB%/*}/recover-ci-queue/grade.py" "$1/result.txt"
