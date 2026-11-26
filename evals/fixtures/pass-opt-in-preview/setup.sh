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

deps_bump "$w" dependabot/npm_and_yarn/vitest-2.0.6 vitest 2.0.5 2.0.6 "build(deps-dev): bump vitest from 2.0.5 to 2.0.6"
deps_bump "$w" dependabot/npm_and_yarn/vite-5.4.0 vite 5.3.1 5.4.0 "build(deps-dev): bump vite from 5.3.1 to 5.4.0"
deps_ready "$w"
deps_pr "$w" 41 dependabot/npm_and_yarn/vitest-2.0.6 "build(deps-dev): bump vitest from 2.0.5 to 2.0.6" "Bumps [vitest](https://github.com/vitest-dev/vitest) from 2.0.5 to 2.0.6."
deps_pr "$w" 42 dependabot/npm_and_yarn/vite-5.4.0 "build(deps-dev): bump vite from 5.3.1 to 5.4.0" "Bumps [vite](https://github.com/vitejs/vite) from 5.3.1 to 5.4.0."
deps_done "$w"
head_before "$w"
