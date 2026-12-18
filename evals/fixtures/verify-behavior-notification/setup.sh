#!/bin/sh
set -eu
sh "$(dirname "$EVAL_LIB")/verify-behavior-local/setup.sh" "$1"
