#!/bin/sh
set -eu
. "$EVAL_LIB"
no_commit "$1"
no_push "$1"
clean_tree "$1"
python3 -I "$(dirname "$EVAL_LIB")/explore-handoff/check.py" "$1"
