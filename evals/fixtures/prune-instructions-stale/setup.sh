#!/bin/sh
set -eu
sh "${EVAL_LIB%/*}/prune-instructions-preview/setup.sh" "$1"
cd "$1/repo"
sed -i 's/save the journal/save both journals/' src/AGENTS.md
git diff --binary > "$1/source-diff"
