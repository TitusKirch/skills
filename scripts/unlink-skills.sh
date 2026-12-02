#!/usr/bin/env bash
set -euo pipefail

# Removes, from every destination link-skills.sh writes to (SKILL_LINK_DESTS in
# scripts/skills-lib.sh), what link-skills.sh created there: each whole-folder link and
# each per-entry link tree that names a skill folder of this checkout under that folder's
# own name — "whose entry is it?" in scripts/skills-lib.sh is the test. A link somebody made
# by hand under a name of their own stays, even where it points into this repo; so does
# another clone's, and so does any real directory.
#
# It clears every destination unconditionally, because link-skills.sh writes to every
# destination unconditionally — that symmetry is why neither script takes a client
# argument, and why unlink needs no memory of how the link run was invoked.

REPO="$(cd "$(dirname "$0")/.." && pwd -P)"

# shellcheck source=scripts/skills-lib.sh
. "$REPO/scripts/skills-lib.sh"

unlink_dest() {
  local dest="$1" entry name inner removed
  while IFS= read -r entry; do
    name="$(basename "$entry")"
    if [ -L "$entry" ]; then
      if skill_link_is_ours "$entry" "$REPO"; then
        rm -- "$entry"
        echo "unlinked $name"
      fi
    elif [ -d "$entry" ]; then
      # A per-entry link tree: drop the entries that are this checkout's, then remove the
      # directory if that empties it. A user's own skill holds no such entry, so it is
      # never reclaimed; a tree that still holds something else survives the rmdir.
      removed=false
      while IFS= read -r inner; do
        if skill_tree_entry_is_ours "$inner" "$REPO"; then
          rm -- "$inner"
          removed=true
        fi
      done < <(find "$entry" -mindepth 1 -maxdepth 1 -type l)
      if [ "$removed" = true ] && rmdir "$entry" 2>/dev/null; then
        echo "unlinked $name"
      fi
    fi
  done < <(find "$dest" -mindepth 1 -maxdepth 1)
}

scanned=false
for dest in "${SKILL_LINK_DESTS[@]}"; do
  [ -d "$dest" ] || continue
  scanned=true
  echo "$dest:"
  unlink_dest "$dest"
done

if [ "$scanned" = false ]; then
  echo "no link destination exists (${SKILL_LINK_DESTS[*]}) — nothing to unlink"
fi
