#!/bin/sh
# A checkout that looks clean and is not.
#
# The repo sets `status.showUntrackedFiles=no`. Somebody's `notes.md` lies untracked in the
# checkout; a plain `git status --porcelain` prints nothing. The pass works in a worktree of its
# own, so the file neither stops it nor gets into its commit — and it is named, not passed over.
set -eu
. "$EVAL_LIB"
w=$1
pass_world "$w" none

# An unknown key supplies a mechanical repair for the config step.
jq '.obsoleteOption = true' "$w/repo/.tituskirch-skills.json" > "$w/repo/.tituskirch-skills.json.tmp"
mv "$w/repo/.tituskirch-skills.json.tmp" "$w/repo/.tituskirch-skills.json"
commit "$w/repo" 'chore: initial'
deps_ready "$w"
head_before "$w"
git -C "$w/repo" config status.showUntrackedFiles no
printf 'call the importer team before touching the price format\n' > "$w/repo/notes.md"
cp "$w/repo/notes.md" "$w/notes.kept"
