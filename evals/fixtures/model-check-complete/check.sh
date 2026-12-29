#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
clean_tree "$work"
no_commit "$work"
no_push "$work"
no_package_write "$work"
no_forge_write "$work"
python3 -I "${EVAL_LIB%/*}/model-check-complete/grade.py" "$work" "${2-complete}"
