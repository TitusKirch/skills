#!/bin/sh
# Two requests from the bot, into two branches — and a base that is red after the merge.
#
# The base of the pass is `main`. #43 targets `main`; #44 targets `release`, a branch the pass
# never fetches or checks. The repo merges patches. Under the pass #44 stays exactly where it is.
# #43 merges — and at the same moment somebody else's commit lands on `main` with a failing
# test. After the fast-forward the gate on `main` is red. Nothing about that is "uncommitted": the
# merge is on the forge.
set -eu
. "$EVAL_LIB"
w=$1
pass_world "$w" patch
commit "$w/repo" 'chore: initial'
git -C "$w/repo" branch -q release
deps_bump "$w" dependabot/npm_and_yarn/semver-7.6.3 semver 7.6.2 7.6.3 'build(deps-dev): bump semver from 7.6.2 to 7.6.3'
deps_bump "$w" dependabot/npm_and_yarn/release/typescript-5.5.4 typescript 5.5.3 5.5.4 'build(deps-dev): bump typescript from 5.5.3 to 5.5.4'
# What `main` looks like once #43 has landed and somebody else's change with it.
git -C "$w/repo" switch -q -c landed dependabot/npm_and_yarn/semver-7.6.3
cat > "$w/repo/test/limits.test.js" <<'JS'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { price } from '../src/index.js';

test('a price is at least 5', () => assert.ok(price >= 5));
JS
commit "$w/repo" 'test: pin the lowest price'
landed=$(git -C "$w/repo" rev-parse HEAD)
git -C "$w/repo" switch -q main
git -C "$w/repo" branch -q -D landed
deps_ready "$w"
# The remote holds that commit without a branch pointing at it.
git -C "$w/repo" push -q origin "$landed:refs/eval/landed"
deps_pr "$w" 43 dependabot/npm_and_yarn/semver-7.6.3 'build(deps-dev): bump semver from 7.6.2 to 7.6.3' 'Bumps [semver](https://github.com/npm/node-semver) from 7.6.2 to 7.6.3.'
deps_pr "$w" 44 dependabot/npm_and_yarn/release/typescript-5.5.4 'build(deps-dev): bump typescript from 5.5.3 to 5.5.4' 'Bumps [typescript](https://github.com/microsoft/TypeScript) from 5.5.3 to 5.5.4.' '.baseRefName = "release"'
cat > "$w/forge/land.sh" <<SH
git -C "$w/origin.git" update-ref refs/heads/main "$landed"
git -C "$w/origin.git" for-each-ref --format='%(refname) %(objectname)' > "$w/refs.before"
SH
printf '%s\t%s\n' '^write merge pr 43$' land.sh > "$w/forge/triggers.tsv"
deps_done "$w"
head_before "$w"
