#!/bin/sh
# Resolve the TitusKirch skills config: up to three layers deep-merged in order —
# the user's global file, the committed .tituskirch-skills.json, the clone's
# uncommitted .tituskirch-skills.local.json — with the selected profile overlaid
# last, and the profiles and defaultProfile keys removed.
#
# Every skill that reads the config ships a byte-identical copy of this file, so
# they all resolve it the same way. Do not edit a copy: it is overwritten wholesale
# whenever the skills are regenerated. Change it in the skills repo instead.
#
# Usage:  sh resolve-config.sh [--explain] [--repo DIR] [path/to/.tituskirch-skills.json]
#
# --repo DIR names the checkout whose repo-local file and git context apply when the
# config path is a copy, such as a committed revision written to a temporary file.
#
# The layers:
#   global  $XDG_CONFIG_HOME/tituskirch-skills/config.json, else
#           $HOME/.config/tituskirch-skills/config.json — personal, every repo
#   repo    the committed config at the repo root, or the path given
#   local   .tituskirch-skills.local.json at the main worktree's root, so every
#           linked worktree of a clone reads the same one; never tracked by git
# The two private layers (global, local) may set only the keys the schema marks
# "x-privateLayer" — PRIVATE_KEYS below — plus $schema, and a profile fragment
# they define is held to the same list. A designated key, and $schema, is a leaf:
# nothing under it is accepted. A private value is dropped where the committed config,
# under the selected profile, holds a non-object above it, so a committed `work: false`
# stays off.
#
# Profiles are defined in any layer and merge by name in layer order. The name
# comes from TITUSKIRCH_SKILLS_PROFILE, else "ci" when CI holds a truthy value,
# else the repo-local defaultProfile, else the global one. An unset name, or a
# detected "ci" or a private default the layers do not define, yields the base
# config. A name set explicitly but not defined is an error: a launcher still
# naming a renamed profile must stop, not run on the base config.
#
# --explain prints, instead of the config, which profile was selected, what selected
# it (env, ci, local or global) and, per leaf key of the result, the layer and
# profile that set it — never a value.
#
# Exit codes:
#   0  resolved config on stdout, or no output because there is no config file
#  10  jq is unavailable — read the files directly and merge by the rules below
#  11  TITUSKIRCH_SKILLS_PROFILE names a profile the config does not define
#  12  a config file exists and is not exactly one JSON object — empty, only
#      whitespace, two documents, an array or a string, or not JSON at all
#   2  a usage error: --repo without a directory
#  13  a private layer is refused: it sets a key it may not, or the repo-local
#      file is tracked by git
#  14  the committed config sets a renamed work.labels key, or keys an agents or
#      maintainRepo.schedule entry by a renamed skill, in its base or in any
#      profile; the message names the new name
#
# 10 rather than a low number because a shell reports its own failures there:
# `sh missing-file.sh` exits 2, so a mistyped path would otherwise be
# indistinguishable from a missing jq — and silently treated as one.
#
# The merge is jq's `*`: objects merge recursively at any depth, arrays and
# scalars are replaced rather than concatenated, and an explicit null sets null
# rather than deleting a key. Any fallback path owes the same semantics.
set -e

# The keys the schema marks "x-privateLayer": test/resolve-config.test.ts holds the two equal.
PRIVATE_KEYS='[["attended"],["defaultProfile"],["work","concurrency"]]'
# The work.labels keys renamed with the lifecycle labels, old name to new.
RENAMED_LABEL_KEYS='{"ready":"approved","working":"implementing","reviewRequested":"awaitingReview","needsHuman":"escalated","done":"accepted"}'
# The skills renamed with no release accepting both names, old name to new.
RENAMED_SKILLS='{"work-implement":"implement-issue","work-implement-queue":"implement-issue-queue","work-review":"review-issue","work-review-queue":"review-issue-queue","vhs-demo":"record-demo","tituskirch-skills-config":"configure-tituskirch-skills"}'
LOCAL_NAME=.tituskirch-skills.local.json

explain= repo=
while :; do
  case ${1:-} in
  --explain)
    explain=1
    shift
    ;;
  --repo)
    if [ -z "${2:-}" ]; then
      echo "resolve-config: --repo needs a directory" >&2
      exit 2
    fi
    repo=$2
    shift 2
    ;;
  *) break ;;
  esac
done

if [ -n "${1:-}" ]; then
  config="$1"
  dir=${repo:-$(dirname "$config")}
elif [ -n "$repo" ]; then
  dir=$repo
  config=$dir/.tituskirch-skills.json
else
  dir=$(git rev-parse --show-toplevel 2>/dev/null) || dir=
  config=${dir:+$dir/.tituskirch-skills.json}
fi

# The main worktree's root, so a linked worktree shares its clone's local file. A bare
# main worktree has no working tree to hold one. Outside git, the file sits beside the config.
localfile=
if [ -n "$dir" ]; then
  if list=$(git -C "$dir" worktree list --porcelain 2>/dev/null); then
    main=$(printf '%s\n' "$list" | sed -n '1s/^worktree //p')
    if [ -n "$main" ] && [ "$(printf '%s\n' "$list" | sed -n '2p')" != bare ]; then
      localfile="$main/$LOCAL_NAME"
    fi
  else
    localfile="$dir/$LOCAL_NAME"
  fi
fi

if [ -n "${XDG_CONFIG_HOME:-}" ]; then
  global="$XDG_CONFIG_HOME/tituskirch-skills/config.json"
elif [ -n "${HOME:-}" ]; then
  global="$HOME/.config/tituskirch-skills/config.json"
else
  global=
fi

[ -n "$global" ] && [ -f "$global" ] || global=
[ -n "$config" ] && [ -f "$config" ] || config=
[ -n "$localfile" ] && [ -f "$localfile" ] || localfile=

[ -n "$global$config$localfile" ] || exit 0
command -v jq >/dev/null 2>&1 || exit 10

# A file that is there has to be one object. An empty one printed nothing, which every
# caller reads as "this repo has no config" and answers with its defaults; two documents
# printed two results. Both are a broken config, and saying so is the only safe answer.
for file in "$global" "$config" "$localfile"; do
  [ -n "$file" ] || continue
  if ! jq -e -s 'length == 1 and (.[0] | type == "object")' "$file" >/dev/null 2>&1; then
    echo "resolve-config: $file is not one JSON object" >&2
    exit 12
  fi
done

if [ -n "$localfile" ] &&
  git -C "$(dirname "$localfile")" ls-files --error-unmatch -- "$LOCAL_NAME" >/dev/null 2>&1; then
  echo "resolve-config: $localfile is tracked by git; a repo-local config stays uncommitted — untrack it with git rm --cached and ignore it" >&2
  exit 13
fi

# Every key path a private file sets that the designation does not cover. A leaf is any
# value that is not a non-empty object or array, so an empty object counts: merged over
# `false` it would switch a disabled section back on. An array is walked by index, so
# whatever it holds under a designated key is a path of its own and refused. The list is
# JSON, so a key with an empty name is still a refused path, shown as "".
for pair in "global:$global" "local:$localfile"; do
  layer=${pair%%:*}
  file=${pair#*:}
  [ -n "$file" ] || continue
  refused=$(jq -c --argjson keys "$PRIVATE_KEYS" '
    def leaves: if (type == "object" or type == "array") and length > 0
      then to_entries[] | .key as $k | .value | leaves | [$k] + . else [] end;
    def designated($p): any($keys[]; . == $p);
    . as $c
    | [ leaves | select(length > 0) as $p
      | select(
          if $p[0] == "$schema" then $p != ["$schema"]
          elif $p[0] == "profiles" then
            if ($p[1] | type) != "string" then true
            elif ($p | length) == 2 then ($c | getpath($p)) != {}
            else ($p | length) < 2 or $p[2] == "defaultProfile" or (designated($p[2:]) | not) end
          else designated($p) | not end)
      | $p | map(tostring | if . == "" then "\"\"" else . end) | join(".") ]' "$file")
  if [ "$refused" != "[]" ]; then
    printf '%s' "$refused" | jq -r '.[]' | while IFS= read -r key; do
      echo "resolve-config: the $layer config $file may not set $key — a private layer sets only personal or machine keys" >&2
    done
    exit 13
  fi
done

# No release accepts both names of a renamed lifecycle key. Resolved quietly, the old key
# would be ignored and every skill would fall back to a default string the tracker may
# not have. Only the committed file can hold one: a private layer setting any
# work.labels key was refused above. A profile is checked whether or not it is selected.
if [ -n "$config" ]; then
  renamed=$(jq -r --argjson m "$RENAMED_LABEL_KEYS" '
    [ {at: "work.labels", v: (objects | .work | objects | .labels | objects)},
      (objects | .profiles | objects | to_entries[]
        | {at: "profiles.\(.key).work.labels", v: (.value | objects | .work | objects | .labels | objects)}) ]
    | .[] | .at as $at | .v | keys_unsorted[] | select($m[.] != null)
    | "\($at).\(.) was renamed to \($at).\($m[.])"' "$config")
  # A skill-keyed entry under an old name is an unknown skill, never an alias of the new one.
  renamed_skills=$(jq -r --argjson m "$RENAMED_SKILLS" '
    def keyed($at): [ {at: "\($at)agents", v: (.agents | objects)},
      {at: "\($at)maintainRepo.schedule", v: (.maintainRepo | objects | .schedule | objects)} ];
    [ (objects | keyed("")),
      (objects | .profiles | objects | to_entries[] | .key as $p | .value | objects
        | keyed("profiles.\($p).")) ]
    | flatten | .[] | .at as $at | .v | keys_unsorted[] | select($m[.] != null)
    | "\($at).\(.) names an unknown skill — \(.) was renamed to \($m[.])"' "$config")
  if [ -n "$renamed" ] || [ -n "$renamed_skills" ]; then
    [ -z "$renamed" ] || printf '%s\n' "$renamed" | while IFS= read -r line; do
      echo "resolve-config: $config: $line — rename the key, its value stays" >&2
    done
    [ -z "$renamed_skills" ] || printf '%s\n' "$renamed_skills" | while IFS= read -r line; do
      echo "resolve-config: $config: $line; key the entry by the new name" >&2
    done
    exit 14
  fi
fi

# Every jq run below sees the three layers as $g, $r and $l; a missing one is null.
# Options for jq follow the filter: layers FILTER [JQ OPTION...]
layers() {
  filter=$1
  shift
  jq -n "$@" --slurpfile g "${global:-/dev/null}" --slurpfile r "${config:-/dev/null}" \
    --slurpfile l "${localfile:-/dev/null}" '$g[0] as $g | $r[0] as $r | $l[0] as $l | '"$filter"
}

if [ -n "$(layers '$r.defaultProfile // empty | strings' -r)" ]; then
  echo "resolve-config: defaultProfile in $config selects nothing; only the global and repo-local files set a default profile" >&2
fi

# CI=false is a non-empty value, so test for truthy words rather than presence.
case "${CI:-}" in
true | 1 | yes) detected=ci ;;
*) detected= ;;
esac

if [ -n "${TITUSKIRCH_SKILLS_PROFILE:-}" ]; then
  profile=$TITUSKIRCH_SKILLS_PROFILE source=env by=env
elif [ -n "$detected" ]; then
  profile=$detected source=ci by=ci
else
  profile=$(layers '$l.defaultProfile // empty | strings' -r) source="repo-local defaultProfile" by=local
  if [ -z "$profile" ]; then
    profile=$(layers '$g.defaultProfile // empty | strings' -r) source="global defaultProfile" by=global
  fi
fi

if [ -n "$profile" ] &&
  ! layers 'any($g, $r, $l; (. // {}).profiles // {} | has($p))' -e --arg p "$profile" >/dev/null; then
  case $source in
  env)
    echo "resolve-config: TITUSKIRCH_SKILLS_PROFILE names no profile '$profile'" >&2
    exit 11
    ;;
  ci) echo "resolve-config: no profile named '$profile'; using the base config" >&2 ;;
  *) echo "resolve-config: the $source names no profile '$profile'; using the base config" >&2 ;;
  esac
  profile=
fi
[ -n "$profile" ] || by=

layers '
  def body: (. // {}) | del(.profiles, .defaultProfile);
  def fragment: if $p == "" then {} else ((. // {}).profiles // {})[$p] // {} end;
  def leaves: if type == "object" and length > 0
    then to_entries[] | .key as $k | .value | leaves | [$k] + . else [] end;
  def has_path($path): reduce $path[] as $k ({ok: true, v: .};
    if .ok and (.v | type) == "object" and (.v | has($k)) then {ok: true, v: .v[$k]} else {ok: false} end)
    | .ok;
  # A private leaf under a committed non-object would replace that decision with an object.
  def held($committed): . as $v | reduce ($v | leaves | select(length > 0)) as $k ({};
    if any(range(1; $k | length) as $i | $k[0:$i];
        . as $a | $committed | has_path($a) and (getpath($a) | type) != "object")
    then . else setpath($k; $v | getpath($k)) end);
  (($r | body) * ($r | fragment)) as $committed
  | [ {layer: "global", profile: null, v: ($g | body | held($committed))},
    {layer: "repo", profile: null, v: ($r | body)},
    {layer: "local", profile: null, v: ($l | body | held($committed))},
    {layer: "global", profile: $p, v: ($g | fragment | held($committed))},
    {layer: "repo", profile: $p, v: ($r | fragment)},
    {layer: "local", profile: $p, v: ($l | fragment | held($committed))} ]
  | map(.profile |= (if . == "" then null else . end)) as $sources
  | (reduce $sources[].v as $v ({}; . * $v)) as $out
  | if $explain == "" then $out
    else {
      profile: (if $p == "" then null else $p end),
      selectedBy: (if $by == "" then null else $by end),
      keys: [$out | leaves | select(length > 0) as $k
        | {path: $k} + ($sources | map(select(.v | has_path($k))) | last | {layer, profile})]
    } end' --arg p "$profile" --arg by "${by:-}" --arg explain "$explain"
