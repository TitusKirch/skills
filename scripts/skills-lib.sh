#!/usr/bin/env bash
# The shell side of skill discovery. What a skill *is* — a directory at
# skills/<category>/<name> holding a SKILL.md, in a category the generator knows —
# is defined once, in gen-skills.ts, and this reaches it through `--paths`.
#
# It used to be a second definition (`find skills -name SKILL.md | sort`), and the two
# already disagreed: find matched a SKILL.md at any depth where the generator matches
# only depth two, and sorting whole paths puts implement-issue-queue before
# implement-issue where sorting directory names does the reverse. Neither divergence
# had a symptom yet, which is the argument for closing it now rather than later.

# Where a linked skill lands. Two destinations, always, because one client reads each:
# ~/.claude/skills is Claude Code's user scope and the only path it reads, and
# ~/.agents/skills is the vendor-neutral one Codex, Cursor, OpenCode and Gemini CLI
# read — the only one of the two Codex reads at all. Linking both, unconditionally
# rather than by a client argument, is what keeps unlink deterministic: see ADR-0016.
#
# Shared by link-skills.sh, unlink-skills.sh and check-skill-links.sh — unlink
# has to remove exactly what link created, and a second copy of this list is the one
# way that stops being true.
SKILL_LINK_DESTS=("$HOME/.claude/skills" "$HOME/.agents/skills")

# Print each skill's SKILL.md path relative to the repo root, in the generator's order.
# Usage: skills_md_paths <repo-root>
skills_md_paths() {
  local repo="$1"
  node "$repo/scripts/gen-skills.ts" --paths
}

# The pilot's core providers are release directories without a skill entry point.
# Print installable folders, including either form, in checkout-relative paths.
skill_install_dirs() {
  local repo="$1" listing path name
  local names='|'
  listing="$(skills_md_paths "$repo")" || return 1
  [ -n "$listing" ] || return 1
  while IFS= read -r path; do
    path="${path%/SKILL.md}"
    names="$names${path##*/}|"
    printf '%s\n' "$path"
  done <<< "$listing"
  for path in "$repo"/cores/*/capabilities.tsv; do
    [ -f "$path" ] || continue
    path="${path%/capabilities.tsv}"
    name="${path##*/}"
    case "$names" in
      *"|$name|"*) echo "duplicate install entry $name" >&2; return 1 ;;
    esac
    printf 'cores/%s\n' "$name"
  done
}

# Directories that may sit inside a skill folder for development but must never be
# carried into an installation. Eval fixtures (evals/) are the one such dir today:
# a development artifact, so an installed or linked skill leaves it behind — the
# same exclusion Anthropic's skill-creator applies when it packages a skill
# (package_skill.py's ROOT_EXCLUDE_DIRS). Recognised only at the skill root, never
# when nested deeper, matching that tool.
SKILL_DEV_ARTIFACT_DIRS=(evals)

# Whether <skill-dir> carries any root-level dev-artifact directory, so it cannot
# be linked as one whole-folder symlink without dragging the artifact along.
# Usage: skill_has_dev_artifacts <skill-dir>
skill_has_dev_artifacts() {
  local dir="$1" name
  for name in "${SKILL_DEV_ARTIFACT_DIRS[@]}"; do
    [ -d "$dir/$name" ] && return 0
  done
  return 1
}

# Print the basenames of <skill-dir>'s root entries to install, one per line, with
# the dev-artifact dirs left out. Used when a skill can't be whole-folder symlinked
# because it carries such a dir.
# Usage: skill_install_entries <skill-dir>
skill_install_entries() {
  local dir="$1" path name excl excluded
  # dotglob so a root dotfile (e.g. .npmignore) is carried like every other entry;
  # without it "$dir"/* skips dotfiles and the per-entry link tree would silently
  # drop what a whole-folder symlink keeps. Scoped to the subshell so it can't leak.
  (
    shopt -s dotglob
    for path in "$dir"/*; do
      [ -e "$path" ] || continue
      name="$(basename "$path")"
      excluded=false
      for excl in "${SKILL_DEV_ARTIFACT_DIRS[@]}"; do
        [ "$name" = "$excl" ] && excluded=true && break
      done
      [ "$excluded" = true ] && continue
      printf '%s\n' "$name"
    done
  )
}

# --- whose entry is it? ----------------------------------------------------------------------
#
# link-skills.sh names every entry it creates after the skill folder it points at. That is
# the proof of origin, read from the link's own text: an entry is this checkout's when it is
# called <name> and names <this repo>/skills/<category>/<name> or <this repo>/cores/<name>.
# In a link tree, every entry in <name> names a file of exactly that folder. The text is read
# without following the link, so it still answers for a skill that was renamed and whose
# link now points at nothing; and it answers "no" for a link somebody made by hand under a
# name of their own, and for another clone's.
#
# Both scripts set REPO to the PHYSICAL path of the checkout. Reached through a symlinked
# directory, the logical path differs from what a resolved link says, and the same checkout
# looked like a stranger to itself.

# Where a link's text points, as an absolute path whose directory part is physical as far as
# it exists. The link itself is not followed.
# Usage: link_origin <link>
link_origin() {
  local raw parent
  raw="$(readlink "$1" 2>/dev/null)" || return 1
  case "$raw" in /*) ;; *) raw="$(dirname "$1")/$raw" ;; esac
  parent="$(cd "$(dirname "$raw")" 2>/dev/null && pwd -P)" || parent="$(dirname "$raw")"
  printf '%s/%s\n' "$parent" "$(basename "$raw")"
}

# A whole-folder link this checkout's link run created: named like the folder it points at.
# Usage: skill_link_is_ours <entry> <repo> [origin]
skill_link_is_ours() {
  local origin="${3-}"
  [ -L "$1" ] || return 1
  [ -n "$origin" ] || origin="$(link_origin "$1")" || return 1
  case "$origin" in "$2"/skills/*/"$(basename "$1")" | "$2"/cores/"$(basename "$1")") return 0 ;; *) return 1 ;; esac
}

# One entry of a link tree: a link named like the file it points at, inside the skill folder
# the tree is named after.
# Usage: skill_tree_entry_is_ours <entry> <repo> [origin]
skill_tree_entry_is_ours() {
  local origin="${3-}"
  [ -L "$1" ] || return 1
  [ -n "$origin" ] || origin="$(link_origin "$1")" || return 1
  local name="${1%/*}"
  name="${name##*/}"
  case "$origin" in "$2"/skills/*/"$name/${1##*/}" | "$2"/cores/"$name/${1##*/}") return 0 ;; *) return 1 ;; esac
}

# A link tree this checkout's link run created: a real directory that holds nothing but such
# entries, and at least one. An empty directory proves nothing.
# Usage: skill_tree_is_ours <dir> <repo>
skill_tree_is_ours() {
  local entry found=false
  [ -d "$1" ] && [ ! -L "$1" ] || return 1
  while IFS= read -r entry; do
    skill_tree_entry_is_ours "$entry" "$2" || return 1
    found=true
  done < <(find "$1" -mindepth 1 -maxdepth 1)
  [ "$found" = true ]
}
