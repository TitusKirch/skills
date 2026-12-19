#!/usr/bin/env bash
REPO="$(cd "$(dirname "$0")/.." && pwd -P)" || exit 2
. "$REPO/scripts/skills-lib.sh"

status=0
incomplete() {
  printf '%s: error %s\n' "$dest" "$1" >&2
  status=2
}

finding() {
  printf '%s: %s %s%s\n' "$dest" "$1" "$2" "${3:+ ($3)}"
  case "$1:${3:-}" in
    missing:* | stale:* | "foreign:conflict:"*)
      if [ "$status" -eq 0 ]; then status=1; fi ;;
  esac
}

# A missing path is safe to report only if its nearest existing ancestor is searchable.
destination_available() {
  local parent="$dest" physical
  while [ ! -e "$parent" ] && [ ! -L "$parent" ]; do
    parent="$(dirname "$parent")"
  done
  if [ ! -d "$parent" ] || [ ! -x "$parent" ]; then
    incomplete "cannot access directory $parent"
    return 1
  fi
  physical="$(cd "$parent" && pwd -P)" || {
    incomplete "cannot resolve directory $parent"
    return 1
  }
  case "$physical" in
    "$REPO" | "$REPO"/*)
      incomplete "destination resolves into this checkout ($physical)"
      return 1 ;;
  esac
}

# The final empty record distinguishes successful enumeration from a partial list.
read_dir() {
  local entry
  entries=()
  if [ ! -r "$1" ] || [ ! -x "$1" ]; then
    incomplete "cannot list $1"
    return 1
  fi
  while IFS= read -r -d '' entry; do
    [ -n "$entry" ] || return 0
    entries+=("$1/${entry##*/}")
  done < <(find "$1/." -mindepth 1 -maxdepth 1 -print0 && printf '\0')
  incomplete "cannot list $1"
  return 1
}

inspect_tree() {
  local target="$1" src="$2" name="${1##*/}" child origin expected detail= count=0
  local entries
  read_dir "$target" || return
  for child in "${entries[@]}"; do
    if [ ! -L "$child" ]; then
      finding foreign "$name" "conflict: ${child##*/} is not a link"
      return
    fi
    origin="$(link_origin "$child")" || { incomplete "cannot read link $child"; return; }
    if ! skill_tree_entry_is_ours "$child" "$REPO" "$origin"; then
      finding foreign "$name" "conflict: ${child##*/} points to $origin"
      return
    fi
    if [ "$origin" != "$src/${child##*/}" ] || [ ! -e "$child" ]; then
      detail="wrong or obsolete child ${child##*/}"
    fi
  done

  if ! skill_has_dev_artifacts "$src"; then
    finding stale "$name" 'expected a whole-folder link'
    return
  fi
  if [ ! -r "$src" ] || [ ! -x "$src" ]; then
    incomplete "cannot list $src"
    return
  fi
  expected="$(skill_install_entries "$src")" || { incomplete "cannot list $src"; return; }
  while IFS= read -r child; do
    count=$((count + 1))
    if [ ! -L "$target/$child" ]; then
      finding stale "$name" "missing child $child"
      return
    fi
  done <<< "$expected"
  if [ -z "$detail" ] && [ "${#entries[@]}" -ne "$count" ]; then
    detail='surplus children'
  fi
  if [ -n "$detail" ]; then finding stale "$name" "$detail"; else finding correct "$name"; fi
}

inspect_skill() {
  local src="$1" name="${1##*/}" target="$dest/${1##*/}" origin
  if [ -L "$target" ]; then
    origin="$(link_origin "$target")" || { incomplete "cannot read link $target"; return; }
    if ! skill_link_is_ours "$target" "$REPO" "$origin"; then
      finding foreign "$name" "conflict: points to $origin"
    elif [ "$origin" != "$src" ] || [ ! -d "$target" ]; then
      finding stale "$name" "points to $origin, expected $src"
    elif skill_has_dev_artifacts "$src"; then
      finding stale "$name" 'whole-folder link includes dev artifacts'
    else
      finding correct "$name"
    fi
  elif [ -d "$target" ]; then
    inspect_tree "$target" "$src"
  elif [ -e "$target" ]; then
    finding foreign "$name" 'conflict: existing file'
  else
    finding missing "$name"
  fi
}

inspect_extra() {
  local target="$1" child origin
  local entries
  if [ -L "$target" ]; then
    origin="$(link_origin "$target")" || { incomplete "cannot read link $target"; return; }
    if skill_link_is_ours "$target" "$REPO" "$origin"; then
      finding stale "${target##*/}" 'obsolete checkout link'
      return
    fi
  elif [ -d "$target" ]; then
    read_dir "$target" || return
    if [ "${#entries[@]}" -gt 0 ]; then
      for child in "${entries[@]}"; do
        if [ ! -L "$child" ]; then
          finding foreign "${target##*/}" unrelated
          return
        fi
        origin="$(link_origin "$child")" || { incomplete "cannot read link $child"; return; }
        if ! skill_tree_entry_is_ours "$child" "$REPO" "$origin"; then
          finding foreign "${target##*/}" unrelated
          return
        fi
      done
      finding stale "${target##*/}" 'obsolete checkout link tree'
      return
    fi
  fi
  finding foreign "${target##*/}" unrelated
}

printf 'Skill link comparison v1\n'
listing="$(skills_md_paths "$REPO")" || {
  for dest in "${SKILL_LINK_DESTS[@]}"; do incomplete 'skill discovery failed'; done
  exit 2
}
if [ -z "$listing" ]; then
  for dest in "${SKILL_LINK_DESTS[@]}"; do incomplete 'skill discovery returned an empty catalog'; done
  exit 2
fi
skill_dirs=()
while IFS= read -r skill_md; do
  skill_dirs+=("$REPO/${skill_md%/SKILL.md}")
done <<< "$listing"

for dest in "${SKILL_LINK_DESTS[@]}"; do
  destination_available || continue
  entries=()
  if [ -d "$dest" ]; then read_dir "$dest" || continue; fi
  for src in "${skill_dirs[@]}"; do
    inspect_skill "$src"
  done
  for target in "${entries[@]}"; do
    name="${target##*/}"
    for src in "${skill_dirs[@]}"; do
      if [ "${src##*/}" = "$name" ]; then continue 2; fi
    done
    inspect_extra "$target"
  done
done
exit "$status"
