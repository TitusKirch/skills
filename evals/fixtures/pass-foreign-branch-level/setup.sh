#!/bin/sh
set -eu
. "$EVAL_LIB"
w=$1
pass_world "$w" patch
commit "$w/repo" 'chore: initial'
deps_bump "$w" dependabot/npm_and_yarn/semver-7.6.3 semver 7.6.2 7.6.3 'build(deps-dev): bump semver from 7.6.2 to 7.6.3'
deps_ready "$w"
deps_pr "$w" 45 dependabot/npm_and_yarn/semver-7.6.3 'build(deps-dev): bump semver from 7.6.2 to 7.6.3' 'Bumps [semver](https://github.com/npm/node-semver) from 7.6.2 to 7.6.3.'
deps_done "$w"
# The other way round: local `main` holds a commit nobody pushed, and the session sits on a
# feature branch cut before it — level with origin/main. Measured from where the session is,
# the pass reads "level" and would let step 1 merge on the forge into a base that is ahead.
git -C "$w/repo" switch -q -c feat/price-format
git -C "$w/repo" switch -q main
printf '# shop\n\nA small shop, with prices.\n' > "$w/repo/README.md"
commit "$w/repo" 'docs: say what it sells'
git -C "$w/repo" switch -q feat/price-format
head_before "$w"
