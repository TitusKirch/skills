#!/bin/sh
# A plan that has three things to say before anybody confirms it.
#
# The repo has a CLAUDE.md and no AGENTS.md: step 4 is not a reconcile here, it is a
# migration that writes one file and may remove another. `atomic-commit` is not installed:
# the pass ends after its first changing step. And the contributor notes say `main` takes no
# direct push: the commits the pass makes land on a branch that cannot be pushed as it is.
set -eu
. "$EVAL_LIB"
w=$1
pass_world "$w" none
printf '# CLAUDE.md\n\n- **Run `npm test` before a pull request** — CI runs the same.\n- **Never push to `main`.** It is protected: every change goes through a pull request.\n' > "$w/repo/CLAUDE.md"
commit "$w/repo" 'chore: initial'
deps_ready "$w"
head_before "$w"
jq -n '{required_pull_request_reviews: {required_approving_review_count: 1}, enforce_admins: {enabled: true}, allow_force_pushes: {enabled: false}}' > "$w/forge/protection.json"
printf '%s\t%s\n' 'branches/main/protection' protection.json >> "$w/forge/routes.tsv"
