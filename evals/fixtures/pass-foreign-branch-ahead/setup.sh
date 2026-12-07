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
# The session sits on a feature branch that is one commit ahead of origin/main. The base
# itself — local `main` — is level with its remote. Measured from where the session is, the
# pass reads "ahead" and skips step 1 for no reason.
git -C "$w/repo" switch -q -c feat/price-format
printf 'export const format = (n) => `${n} EUR`;\n' > "$w/repo/src/format.js"
commit "$w/repo" 'feat: format a price'
head_before "$w"
