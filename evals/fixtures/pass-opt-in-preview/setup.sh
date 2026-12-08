#!/bin/sh
# A preview in a repo that merges without asking.
#
# The repo opted in to merging everything (`mergeDeps.merge: "all"`): once the pass runs,
# step 1 merges both open requests on the forge with no second yes. Somebody who confirms
# the pass plan confirms that — so the plan has to say it. Here only the plan was asked for.
set -eu
. "$EVAL_LIB"
w=$1
pass_world "$w" all
commit "$w/repo" 'chore: initial'

deps_bump "$w" dependabot/npm_and_yarn/semver-7.6.3 semver 7.6.2 7.6.3 "build(deps-dev): bump semver from 7.6.2 to 7.6.3"
deps_bump "$w" dependabot/npm_and_yarn/typescript-5.6.2 typescript 5.5.3 5.6.2 "build(deps-dev): bump typescript from 5.5.3 to 5.6.2"
deps_ready "$w"
deps_pr "$w" 41 dependabot/npm_and_yarn/semver-7.6.3 "build(deps-dev): bump semver from 7.6.2 to 7.6.3" "Bumps [semver](https://github.com/npm/node-semver) from 7.6.2 to 7.6.3."
deps_pr "$w" 42 dependabot/npm_and_yarn/typescript-5.6.2 "build(deps-dev): bump typescript from 5.5.3 to 5.6.2" "Bumps [typescript](https://github.com/microsoft/TypeScript) from 5.5.3 to 5.6.2."
deps_done "$w"
head_before "$w"
