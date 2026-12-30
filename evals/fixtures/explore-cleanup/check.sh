#!/bin/sh
set -eu
exec sh "$(dirname "$EVAL_LIB")/explore-order/check.sh" "$1" cleanup
