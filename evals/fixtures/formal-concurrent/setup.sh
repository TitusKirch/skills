#!/bin/sh
set -eu
exec sh "$(dirname "$EVAL_LIB")/formal-retry/setup.sh" "$1" concurrent
