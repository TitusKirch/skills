#!/bin/sh
set -eu
. "$EVAL_LIB"
. "${EVAL_LIB%/*}/modernize-pr.sh"
modernize_checks "$1" redesign
