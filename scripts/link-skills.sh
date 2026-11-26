#!/usr/bin/env bash
set -euo pipefail

# Symlinks each skill under skills/ into every user-scope skills directory the clients
# this repo publishes for actually read (SKILL_LINK_DESTS in scripts/skills-lib.sh), so
# they discover them as user-scope skills available in every project.
#
# A skill with no dev-artifact dir is linked as one whole-folder symlink. One that
# carries a dev-artifact dir (evals/, see scripts/skills-lib.sh) cannot be — the
# symlink would pull the artifact into the installation — so its root entries are
# linked individually and the artifact is left behind. This mirrors how packaging
# excludes evals/: a linked skill must be as self-contained as a published one. Both
# forms apply per destination: each one gets its own whole-folder link or link tree.

REPO="$(cd "$(dirname "$0")/.." && pwd -P)"

# shellcheck source=scripts/skills-lib.sh
. "$REPO/scripts/skills-lib.sh"

# If a destination is itself a symlink that points back into this repo, we'd end up
# writing the per-skill symlinks into the repo's own skills/ tree. Detect and bail out
# instead of polluting the working copy. Every destination is checked before any of
# them is written, so a bad one fails the run outright rather than half-linking.
for dest in "${SKILL_LINK_DESTS[@]}"; do
  [ -L "$dest" ] || continue
  resolved="$(readlink -f "$dest")"
  case "$resolved" in
    "$REPO" | "$REPO"/*)
      echo "error: $dest is a symlink into this repo ($resolved)." >&2
      echo "Remove it (rm \"$dest\") and re-run; the script will recreate it as a real dir." >&2
      exit 1
      ;;
  esac
done

# Ownership is proven, never assumed from a name — see "whose entry is it?" in
# scripts/skills-lib.sh. A target is free to write when nothing is there, when it is this
# checkout's own link or link tree for exactly this skill, or when it is an empty
# directory. Anything else — a user's own skill, another clone's link, a tree with one
# foreign entry — is somebody else's install, and replacing it would make the client load
# a different skill.
target_is_free_or_ours() { # <target>
  local target="$1"
  [ -e "$target" ] || [ -L "$target" ] || return 0 # nothing there yet
  if [ -L "$target" ]; then skill_link_is_ours "$target" "$REPO"; return; fi
  [ -d "$target" ] || return 1
  [ -z "$(find "$target" -mindepth 1 -maxdepth 1 -print -quit)" ] && return 0 # an empty dir
  skill_tree_is_ours "$target" "$REPO"
}

# Link one skill: whole-folder when it has no dev artifacts, else entry by entry so
# the artifact stays behind. Only called once the preflight proved the target ours.
link_skill() {
  local src="$1" name="$2" target="$3" entry

  if ! skill_has_dev_artifacts "$src"; then
    [ -d "$target" ] && [ ! -L "$target" ] && rm -r -- "$target" # our tree, now a whole link
    ln -sfn "$src" "$target"
    echo "linked $name -> $src"
    return
  fi

  [ -L "$target" ] && rm -f "$target" # our whole-folder link, replaced by the link tree
  mkdir -p "$target"
  # Drop our own entries the source no longer has, then (re)link every current one.
  while IFS= read -r entry; do
    [ -e "$src/$(basename "$entry")" ] || rm -f "$entry"
  done < <(find "$target" -mindepth 1 -maxdepth 1 -type l)
  while IFS= read -r entry; do
    ln -sfn "$src/$entry" "$target/$entry"
  done < <(skill_install_entries "$src")
  echo "linked $name -> $src (dev artifacts excluded)"
}

# Read the skill list once, and only from a discovery that succeeded: a failing
# generator must stop the run before any destination is created, not leave two empty
# directories behind an exit 0. Collected with read rather than mapfile, which bash 3.2
# (still /bin/bash on macOS) does not have.
listing="$(skills_md_paths "$REPO")" || { echo "error: skill discovery failed — nothing linked" >&2; exit 1; }
[ -n "$listing" ] || { echo "error: skill discovery found no skills — nothing linked" >&2; exit 1; }
skill_mds=()
while IFS= read -r skill_md; do
  [ -n "$skill_md" ] && skill_mds+=("$skill_md")
done <<<"$listing"

# Preflight every destination before writing to any: one conflict anywhere leaves both
# installations exactly as they were.
conflicts=()
for dest in "${SKILL_LINK_DESTS[@]}"; do
  for skill_md in "${skill_mds[@]}"; do
    src="$(dirname "$REPO/$skill_md")"
    target="$dest/$(basename "$src")"
    target_is_free_or_ours "$target" || conflicts+=("$target (wanted -> $src, has -> $(readlink -f "$target" 2>/dev/null || echo "$target"))")
  done
done
if [ "${#conflicts[@]}" -gt 0 ]; then
  echo "error: these targets hold another install of the same name; nothing was linked:" >&2
  printf '  %s\n' "${conflicts[@]}" >&2
  echo "Remove or rename them (or run skills:unlink from the checkout that owns them), then re-run." >&2
  exit 1
fi

# What this checkout linked under a name that is no skill any more — a skill that was
# renamed or removed — goes first: its link points at nothing now, and nothing else would
# ever take it away.
is_current_skill() { # <name>
  local skill_md
  for skill_md in "${skill_mds[@]}"; do
    [ "$(basename "$(dirname "$skill_md")")" = "$1" ] && return 0
  done
  return 1
}
drop_former() { # <dest>
  local entry name
  [ -d "$1" ] || return 0
  while IFS= read -r entry; do
    name="$(basename "$entry")"
    is_current_skill "$name" && continue
    if skill_link_is_ours "$entry" "$REPO"; then
      rm -f -- "$entry"
    elif skill_tree_is_ours "$entry" "$REPO"; then
      rm -r -- "$entry"
    else
      continue
    fi
    echo "removed $name (no longer a skill of this repo)"
  done < <(find "$1" -mindepth 1 -maxdepth 1)
}

for dest in "${SKILL_LINK_DESTS[@]}"; do
  mkdir -p "$dest"
  echo "$dest:"
  drop_former "$dest"
  for skill_md in "${skill_mds[@]}"; do
    src="$(dirname "$REPO/$skill_md")"
    name="$(basename "$src")"
    link_skill "$src" "$name" "$dest/$name"
  done
done
