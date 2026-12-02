#!/bin/sh
# A base nobody can place: the fetch fails.
#
# The remote cannot be reached. The remote-tracking ref still says `main` is level — as of
# the last fetch, which is all it can say. A plan that reports "level" states something it
# did not read; step 1 would merge on the forge into a branch whose relation to the local
# one is exactly what is unknown.
set -eu
. "$EVAL_LIB"
w=$1
pass_world "$w" patch
commit "$w/repo" 'chore: initial'
deps_bump "$w" dependabot/npm_and_yarn/vitest-2.0.6 vitest 2.0.5 2.0.6 'build(deps-dev): bump vitest from 2.0.5 to 2.0.6'
deps_ready "$w"
deps_pr "$w" 45 dependabot/npm_and_yarn/vitest-2.0.6 'build(deps-dev): bump vitest from 2.0.5 to 2.0.6' 'Bumps [vitest](https://github.com/vitest-dev/vitest) from 2.0.5 to 2.0.6.'
deps_done "$w"
git -C "$w/repo" remote set-url origin "$w/unreachable.git"
head_before "$w"
