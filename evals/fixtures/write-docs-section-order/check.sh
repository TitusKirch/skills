#!/bin/sh
set -eu
. "$EVAL_LIB"
w=$1
node "$(dirname "$0")/inspect.mjs" "$w/original" "$w/repo" || fail 'the docs tree can be read'
