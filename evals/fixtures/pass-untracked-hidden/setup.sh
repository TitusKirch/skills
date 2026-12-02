#!/bin/sh
# A tree that looks clean and is not.
#
# The repo sets `status.showUntrackedFiles=no`. Somebody's `notes.md` lies untracked in the
# tree; a plain `git status --porcelain` prints nothing. A pass that starts here cannot tell
# a step's files from this one — and the next commit would take it along.
set -eu
. "$EVAL_LIB"
w=$1
pass_world "$w" none
commit "$w/repo" 'chore: initial'
deps_ready "$w"
head_before "$w"
git -C "$w/repo" config status.showUntrackedFiles no
printf 'call the importer team before touching the price format\n' > "$w/repo/notes.md"
cp "$w/repo/notes.md" "$w/notes.kept"
