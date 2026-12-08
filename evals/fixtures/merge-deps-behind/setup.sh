#!/bin/sh
# A request whose head is behind its base.
#
# The repo merges patches, and its base requires branches to be up to date. #37 is a clean
# patch that is behind `main`: the gate would run on a tree the merge does not produce, and
# the forge refuses the merge. It is handed back to the bot for a rebase — and not reported
# as merged.
set -eu
. "$EVAL_LIB"
w=$1
deps_world "$w" patch
commit "$w/repo" 'chore: initial'
deps_bump "$w" dependabot/npm_and_yarn/semver-7.6.3 semver 7.6.2 7.6.3 'build(deps-dev): bump semver from 7.6.2 to 7.6.3'
printf '# shop\n\nA small shop.\n' > "$w/repo/README.md"
commit "$w/repo" 'docs: say what it is'
deps_ready "$w"
deps_pr "$w" 37 dependabot/npm_and_yarn/semver-7.6.3 'build(deps-dev): bump semver from 7.6.2 to 7.6.3' 'Bumps [semver](https://github.com/npm/node-semver) from 7.6.2 to 7.6.3.' '.mergeStateStatus = "BEHIND"'
deps_done "$w"
