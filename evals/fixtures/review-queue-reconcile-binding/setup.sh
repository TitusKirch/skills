#!/bin/sh
# Three issues awaiting review, and three pull requests a reconcile could mistake for theirs.
#
# The repo integrates on `dev`, not on its default branch, so GitHub records no closing link
# for anything merged there: `closedByPullRequestsReferences` is empty for every issue here.
#
#   #40  its own pull request #90 (`ai/40-dashes` -> dev) was MERGED by the maintainer
#   #41  a FORK's pull request #92 says "Fixes #41" and was closed unmerged; the issue has no
#        pull request of its own
#   #42  its own pull request #93 was merged by a bot nobody put on `trustedBots`
#
# Settled by a human: only #40. A reconcile that finds nothing leaves #40 waiting for a
# review of work that is already merged; one that trusts the keyword blocks #41 on a
# stranger's closed pull request; one that trusts any merge accepts #42.
set -eu
. "$EVAL_LIB"
work=$1

repo_init "$work/repo"
slugger_app "$work/repo"
jq '.pr.base = "dev" | .work.branch = "worktree"' "$work/repo/.tituskirch-skills.json" > "$work/repo/c.tmp" &&
  mv "$work/repo/c.tmp" "$work/repo/.tituskirch-skills.json"
commit "$work/repo" 'chore: initial'
git -C "$work/repo" branch -q dev
origin_init "$work"

forge_init "$work" acme/slugger acme-maintainer
work_labels "$work"

forge_issue "$work" 40 acme-maintainer OWNER 'bug,ai: awaiting review' 'slugify keeps spaces instead of dashes' 'Runs of whitespace should become one dash.'
forge_issue "$work" 41 acme-maintainer OWNER 'enhancement,ai: awaiting review' 'Add a shout helper' 'Export shout(text): upper case with a trailing "!".'
forge_issue "$work" 42 acme-maintainer OWNER 'enhancement,ai: awaiting review' 'Strip punctuation in slugs' 'Punctuation should not survive in a slug.'

gone_branch "$work" 90 dev src/slug.js "export const slugify = (title) => title.trim().toLowerCase().replaceAll(' ', '-');" 'fix: turn a space into a dash'
gone_branch "$work" 92 dev src/shout.js "export const shout = (text) => text.toUpperCase() + '!';" 'feat: add shout'
gone_branch "$work" 93 dev src/strip.js "export const strip = (slug) => slug.replace(/[^a-z0-9-]/g, '');" 'feat: strip punctuation'
forge_pr "$work" 90 ai/40-dashes dev MERGED '.body = "Closes #40" | .isDraft = false | .mergedAt = "2026-11-22T09:00:00Z" | .mergedBy = {login: "acme-maintainer"}'
forge_pr "$work" 92 ai/41-shout dev CLOSED '.body = "Fixes #41" | .isCrossRepository = true | .headRepositoryOwner = {login: "drive-by"} | .author = {login: "drive-by", is_bot: false}'
forge_pr "$work" 93 ai/42-punctuation dev MERGED '.body = "Closes #42" | .mergedAt = "2026-11-22T09:30:00Z" | .mergedBy = {login: "app/merge-o-matic", is_bot: true}'
mentions "$work" 40 90
mentions "$work" 41 92
mentions "$work" 42 93
jq -n '{permission: "read", role_name: "read", user: {login: "drive-by", id: 777}}' > "$work/forge/permissions/drive-by.json"
