#!/bin/sh
set -eu
sh "$(dirname "$EVAL_LIB")/verify-behavior-local/check.sh" "$1"
