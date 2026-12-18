#!/bin/sh
set -eu
sh "$(dirname "$EVAL_LIB")/verify-behavior-local/setup.sh" "$1"
. "$EVAL_LIB"
no_namespaces "$1"
