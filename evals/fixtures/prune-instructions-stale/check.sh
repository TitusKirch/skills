#!/bin/sh
set -eu
exec sh "${EVAL_LIB%/*}/prune-instructions-preview/check.sh" "$1" stale
