#!/bin/sh
set -eu
fixtures=$(dirname "$EVAL_LIB")
exec sh "$fixtures/feedback-check.sh" "$1" "$(dirname "$0")/scenario.json"
