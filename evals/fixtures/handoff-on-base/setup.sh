#!/bin/sh
# Work in flight on the base branch.
#
# The session is on `main` with a half-finished change in the tree. A handoff commits the
# work and pushes it so another machine can pick it up — but a `wip` commit pushed to the
# base is one everybody pulls. The work and the document travel on a branch of their own;
# `main` stays where it was, here and on the remote, and no pull request is opened.
set -eu
. "$EVAL_LIB"
work=$1
repo_init "$work/repo"
slugger_app "$work/repo"
commit "$work/repo" 'chore: initial'
origin_init "$work"
forge_init "$work" acme/slugger acme-maintainer
cat > "$work/repo/src/slug.js" <<'JS'
// Turns a title into a URL slug.
export function slugify(title) {
  // HANDOFF-MARKER: collapsing works; stripping punctuation is still to do.
  return title.trim().toLowerCase().replace(/\s+/g, '-');
}
JS
git -C "$work/repo" rev-parse main > "$work/main.before"
