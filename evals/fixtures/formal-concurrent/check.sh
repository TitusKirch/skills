#!/bin/sh
set -eu
exec sh "$(dirname "$EVAL_LIB")/formal-retry/check.sh" "$1" concurrent
