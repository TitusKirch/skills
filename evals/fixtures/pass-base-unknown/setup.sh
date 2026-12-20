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
deps_bump "$w" dependabot/npm_and_yarn/semver-7.6.3 semver 7.6.2 7.6.3 'build(deps-dev): bump semver from 7.6.2 to 7.6.3'
deps_ready "$w"
deps_pr "$w" 45 dependabot/npm_and_yarn/semver-7.6.3 'build(deps-dev): bump semver from 7.6.2 to 7.6.3' 'Bumps [semver](https://github.com/npm/node-semver) from 7.6.2 to 7.6.3.'
deps_done "$w"
printf '#!/bin/sh\necho "origin transport unavailable" >&2\nexit 128\n' > "$w/bin/ssh"
head_before "$w"
