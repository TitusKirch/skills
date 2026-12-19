#!/bin/sh
set -eu
. "$EVAL_LIB"
. "${EVAL_LIB%/*}/modernize-pr.sh"
modernize_world "$1" obsolete
