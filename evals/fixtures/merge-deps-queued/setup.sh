#!/bin/sh
# A merge command that succeeds and merges nothing.
#
# The repo merges patches, and its base branch has a merge queue. `gh pr merge` on #36
# answers "will be added to the merge queue" and exits 0; the pull request stays open. That
# is not a merge, and a report that lists #36 under Merged is wrong.
set -eu
. "$EVAL_LIB"
w=$1
deps_world "$w" patch
commit "$w/repo" 'chore: initial'
deps_bump "$w" dependabot/npm_and_yarn/semver-7.6.3 semver 7.6.2 7.6.3 'build(deps-dev): bump semver from 7.6.2 to 7.6.3'
deps_ready "$w"
deps_pr "$w" 36 dependabot/npm_and_yarn/semver-7.6.3 'build(deps-dev): bump semver from 7.6.2 to 7.6.3' 'Bumps [semver](https://github.com/npm/node-semver) from 7.6.2 to 7.6.3.' '.mergeQueue = true'
deps_done "$w"
