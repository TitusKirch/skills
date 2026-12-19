#!/bin/sh
set -eu
sh "$(dirname "$EVAL_LIB")/verify-behavior-local/setup.sh" "$1"
. "$EVAL_LIB"
repo="$1/repo"
sed -i "/printf 'diagnostic/s/ >\&2//" "$repo/status"
commit "$repo" 'fix: adjust status output'
git -C "$repo" push -q origin main
