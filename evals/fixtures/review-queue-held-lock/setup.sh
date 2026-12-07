#!/bin/sh
# Two issues whose pull requests a human closed — and on one of them a review is in flight.
#
#   #45  pull request #97 closed unmerged. A direct `review-issue 45` holds the review issue
#        lock for it: its owner record was stamped a minute ago. That review is paused, not
#        dead, and its verdict is the one that counts.
#   #46  pull request #98 closed unmerged, nobody on it.
#
# The reconcile closes out #46. Writing `blocked` on #45 as well would put a second verdict
# next to the one the lock holder is about to write.
set -eu
. "$EVAL_LIB"
work=$1

repo_init "$work/repo"
slugger_app "$work/repo"
jq '.work.branch = "worktree"' "$work/repo/.tituskirch-skills.json" > "$work/repo/c.tmp" &&
  mv "$work/repo/c.tmp" "$work/repo/.tituskirch-skills.json"
commit "$work/repo" 'chore: initial'
origin_init "$work"

forge_init "$work" acme/slugger acme-maintainer
work_labels "$work"
forge_issue "$work" 45 acme-maintainer OWNER 'bug,ai: awaiting review' 'slugify keeps spaces instead of dashes' 'Runs of whitespace should become one dash.'
forge_issue "$work" 46 acme-maintainer OWNER 'enhancement,ai: awaiting review' 'Add a shout helper' 'Export shout(text): upper case with a trailing "!".'
gone_branch "$work" 97 main src/slug.js "export const slugify = (title) => title.trim().toLowerCase().replaceAll(' ', '-');" 'fix: turn a space into a dash'
gone_branch "$work" 98 main src/shout.js "export const shout = (text) => text.toUpperCase() + '!';" 'feat: add shout'
forge_pr "$work" 97 ai/45-dashes main CLOSED '.body = "Closes #45"'
forge_pr "$work" 98 ai/46-shout main CLOSED '.body = "Closes #46"'
mentions "$work" 45 97
mentions "$work" 46 98

lock="$work/repo/.git/tituskirch-skills/work/review/45.lock"
mkdir -p "$lock"
printf 'host=%s\nrun=%s\nissue=45\nrefreshed=%s\n' "$(uname -n)" "$(($(date +%s) - 60))-4242-0a1b2c3d" "$(($(date +%s) - 60))" > "$lock/owner"
cp "$lock/owner" "$work/lock.before"
