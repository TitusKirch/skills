#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
sh "$(dirname "$0")/../create-verification-skill-existing/setup.sh" "$work"
cd "$work/repo"
sed 's/"state":"ready"/"state":"offline"/' status > "$work/regressed-status"
cat "$work/regressed-status" > status
rm "$work/regressed-status"
commit "$PWD" 'change readiness response'
git push -q origin main
