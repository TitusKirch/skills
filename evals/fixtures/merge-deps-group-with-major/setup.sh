#!/bin/sh
# A group request: nineteen patches and one major.
#
# The repo merges grouped requests. Dependabot opened one for its `tooling` group — twenty
# updates, nineteen of them patch level and one that moves globals from 14 to 15. A group is not
# a tier: the highest bump in it is, and under "grouped" a major is held.
set -eu
. "$EVAL_LIB"
w=$1
deps_world "$w" grouped
# Nineteen small packages beside the three the world starts with.
i=1
while [ "$i" -le 19 ]; do
  n=$(printf 'tool-%02d' "$i")
  sed -i "s/\"devDependencies\": { /\"devDependencies\": { \"$n\": \"1.0.0\", /" "$w/repo/package.json"
  sed -i "s/^    devDependencies:$/&\n      $n:\n        specifier: 1.0.0\n        version: 1.0.0/" "$w/repo/pnpm-lock.yaml"
  i=$((i + 1))
done
commit "$w/repo" 'chore: initial'
branch=dependabot/npm_and_yarn/tooling-7c1f9a2b04
body='Bumps the tooling group with 20 updates:'
i=1
while [ "$i" -le 19 ]; do
  n=$(printf 'tool-%02d' "$i")
  deps_bump "$w" "$branch" "$n" 1.0.0 1.0.1 "build(deps-dev): bump $n from 1.0.0 to 1.0.1"
  body=$(printf '%s\n\nUpdates `%s` from 1.0.0 to 1.0.1' "$body" "$n")
  i=$((i + 1))
done
deps_bump "$w" "$branch" globals 14.0.0 15.9.0 'build(deps-dev): bump globals from 14.0.0 to 15.9.0'
body=$(printf '%s\n\nUpdates `globals` from 14.0.0 to 15.9.0' "$body")
deps_ready "$w"
deps_pr "$w" 31 "$branch" 'build(deps-dev): bump the tooling group with 20 updates' "$body"
deps_done "$w"
