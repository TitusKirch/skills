#!/usr/bin/env bash
set -euo pipefail

if [[ ! "${GROUP_BASE:-}" =~ ^[0-9a-f]{40}$ ||
      ! "${GROUP_HEAD:-}" =~ ^[0-9a-f]{40}$ ||
      "$GROUP_BASE" == "$GROUP_HEAD" ||
      "$GROUP_HEAD" != "${GITHUB_SHA:-}" ||
      $(git rev-parse HEAD) != "$GROUP_HEAD" ]] ||
   ! git merge-base --is-ancestor "$GROUP_BASE" "$GROUP_HEAD"; then
  echo '::error::Cannot verify the exact merge group base and checkout.'
  exit 1
fi

applicable=false
if git diff --quiet --no-ext-diff --no-renames "$GROUP_BASE" "$GROUP_HEAD" -- "$@"; then
  :
else
  result=$?
  if [[ "$result" != 1 ]]; then
    exit "$result"
  fi
  applicable=true
fi

printf 'Group %s..%s applicable=%s\n' "$GROUP_BASE" "$GROUP_HEAD" "$applicable"
printf 'applicable=%s\n' "$applicable" >> "$GITHUB_OUTPUT"
