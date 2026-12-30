#!/bin/sh
set -eu
sh "$(dirname "$EVAL_LIB")/explore-order/setup.sh" "$1" cleanup
