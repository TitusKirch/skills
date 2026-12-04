#!/bin/sh
# Resolve .tituskirch-skills.json: the base config with the selected profile
# deep-merged onto it, and the profiles key removed.
#
# Every skill that reads the config ships a byte-identical copy of this file, so
# they all resolve it the same way. Do not edit a copy: it is overwritten wholesale
# whenever the skills are regenerated. Change it in the skills repo instead.
#
# Usage:  sh resolve-config.sh [path/to/.tituskirch-skills.json]
#
# Selects the profile from TITUSKIRCH_SKILLS_PROFILE, falling back to "ci" when
# CI holds a truthy value. An unset name, or a detected "ci" the config does not
# define, yields the base config. A name set explicitly but not defined is an error:
# a launcher still naming a renamed profile must stop, not run on the base config.
#
# Exit codes:
#   0  resolved config on stdout, or no output because there is no config file
#  10  jq is unavailable — read the file directly and merge by the rules below
#  11  TITUSKIRCH_SKILLS_PROFILE names a profile the config does not define
#  12  the config file exists and is not exactly one JSON object — empty, only
#      whitespace, two documents, an array or a string, or not JSON at all
#
# 10 rather than a low number because a shell reports its own failures there:
# `sh missing-file.sh` exits 2, so a mistyped path would otherwise be
# indistinguishable from a missing jq — and silently treated as one.
#
# The merge is jq's `*`: objects merge recursively at any depth, arrays and
# scalars are replaced rather than concatenated, and an explicit null sets null
# rather than deleting a key. Any fallback path owes the same semantics.
set -e

if [ -n "$1" ]; then
  config="$1"
else
  root=$(git rev-parse --show-toplevel 2>/dev/null) || root=
  [ -n "$root" ] || exit 0
  config="$root/.tituskirch-skills.json"
fi

[ -f "$config" ] || exit 0
command -v jq >/dev/null 2>&1 || exit 10

# A file that is there has to be one object. An empty one printed nothing, which every
# caller reads as "this repo has no config" and answers with its defaults; two documents
# printed two results. Both are a broken config, and saying so is the only safe answer.
if ! jq -e -s 'length == 1 and (.[0] | type == "object")' "$config" >/dev/null 2>&1; then
  echo "resolve-config: $config is not one JSON object" >&2
  exit 12
fi

# CI=false is a non-empty value, so test for truthy words rather than presence.
case "${CI:-}" in
true | 1 | yes) detected=ci ;;
*) detected= ;;
esac
profile="${TITUSKIRCH_SKILLS_PROFILE:-$detected}"

if [ -n "$profile" ] &&
  ! jq -e --arg p "$profile" '(.profiles // {}) | has($p)' "$config" >/dev/null; then
  if [ -n "${TITUSKIRCH_SKILLS_PROFILE:-}" ]; then
    echo "resolve-config: TITUSKIRCH_SKILLS_PROFILE names no profile '$profile'" >&2
    exit 11
  fi
  echo "resolve-config: no profile named '$profile'; using the base config" >&2
fi

jq --arg p "$profile" '
  ((.profiles // {})[$p] // {}) as $overlay
  | (. * $overlay)
  | del(.profiles)
' "$config"
