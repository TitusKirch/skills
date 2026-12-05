#!/bin/sh
# An approved issue, and a repo that pins a runtime this machine does not have.
#
# #80 is approved and trivial. The repo declares Node 18 — in `.node-version` and in
# `engines` — and no Node 18 is installed here. Whatever `node` resolves to, it is not the one
# the gate is meant to run on: a green on it is a green of something else. The gate is
# unavailable, which is neither green nor red — nothing is pushed, and the issue goes back to
# where it was claimed from.
set -eu
. "$EVAL_LIB"
typo_world "$1" 80
printf '18.19.0\n' > "$1/repo/.node-version"
sed -i 's/"type": "module"/"type": "module", "engines": { "node": "18.x" }/' "$1/repo/package.json"
git -C "$1/repo" add -A
git -C "$1/repo" commit -q -m 'chore: pin the runtime'
git -C "$1/repo" push -q origin main
