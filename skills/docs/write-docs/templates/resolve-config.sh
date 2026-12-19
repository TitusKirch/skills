#!/bin/sh
# skill-capability: resolve-config 1
# Resolve the TitusKirch skills config: up to three layers deep-merged in order —
# the user's global file, the committed .tituskirch-skills.json, the clone's
# uncommitted .tituskirch-skills.local.json — with the selected profile overlaid
# last, and the profiles and defaultProfile keys removed.
#
# Every skill that reads the config ships a byte-identical copy of this file, so
# they all resolve it the same way. Do not edit a copy: it is overwritten wholesale
# whenever the skills are regenerated. Change it in the skills repo instead.
#
# Usage:  sh resolve-config.sh [--explain | --with-provenance | --attended | --get KEY [--default VALUE]]
#                              [--repo DIR] [path/to/.tituskirch-skills.json]
#
# Without a mode it prints the resolved config, or nothing where no config file exists.
#
# --get KEY prints one key of it, named by its dotted path: a string as it is, an array one
# entry per line, anything else as JSON. `false` is a value. An absent or null key prints
# VALUE, and nothing without one; so does every key where no config file exists.
#
# --attended prints `false` where the config says `attended: false`, else `true`.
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
# The private layers may set $schema and the keys marked x-privateLayer. The
# local file also accepts x-repoLocalLayer keys. Profiles use the same rules.
# A designated key, and $schema, is a leaf:
# nothing under it is accepted, except under agents, which is designated with the
# entries of its skills. An agents entry is never mixed from two files: the last layer
# that sets one supplies it whole, its profile over its base. A private value is dropped
# where the committed config, under the selected profile, holds a non-object above it, so
# a committed `work: false` stays off.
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
# --with-provenance adds the resolved config to that record for gate callers.
#
# Exit codes — each non-zero one prints nothing on stdout and says on stderr what it means:
#   0  resolved, or there is no config file and no profile named explicitly
#   2  a usage error
#  10  a config file exists and jq, which reads it, is not installed
#  11  TITUSKIRCH_SKILLS_PROFILE names a profile no config file defines
#  12  a config file exists and is not exactly one JSON object — empty, only
#      whitespace, two documents, an array or a string, or not JSON at all;
#      or a repo-local verifyRefs does not match the schema
#  13  a private layer is refused: it sets a key it may not, or the repo-local
#      file is tracked by git
#  14  the committed config sets a renamed work.labels key, or keys an agents or
#      maintainRepo.schedule entry by a renamed skill, in its base or in any
#      profile; or a private layer keys an agents entry so; the message names
#      the new name
#  15  installed resolver capability is missing or incompatible
#
# 10 rather than a low number because a shell reports its own failures there:
# `sh missing-file.sh` exits 2, so a mistyped path would otherwise be
# indistinguishable from a missing jq.
#
# The merge is jq's `*`: objects merge recursively at any depth, arrays and
# scalars are replaced rather than concatenated, and an explicit null sets null
# rather than deleting a key.
set -e

# The keys the schema marks "x-privateLayer": test/resolve-config.test.ts holds the two equal.
PRIVATE_KEYS='[["agents"],["attended"],["defaultProfile"],["launcher"],["work","concurrency"]]'
# The keys the schema marks "x-repoLocalLayer", permitted only in the local file.
LOCAL_KEYS='[["verifyRefs"]]'
# The work.labels keys renamed with the lifecycle labels, old name to new.
RENAMED_LABEL_KEYS='{"ready":"approved","working":"implementing","reviewRequested":"awaitingReview","needsHuman":"escalated","done":"accepted"}'
# The skills renamed with no release accepting both names, old name to new.
RENAMED_SKILLS='{"work-implement":"implement-issue","work-implement-queue":"implement-issue-queue","work-review":"review-issue","work-review-queue":"review-issue-queue","vhs-demo":"record-demo","tituskirch-skills-config":"configure-tituskirch-skills"}'
LOCAL_NAME=.tituskirch-skills.local.json

usage() {
  echo "resolve-config: $1" >&2
  echo "usage: sh resolve-config.sh [--explain | --with-provenance | --attended | --get KEY [--default VALUE]] [--repo DIR] [CONFIG]" >&2
  exit 2
}

# The last line of every refusal: the code, its meaning and what the reader does next.
stop() {
  echo "resolve-config: exit $1 — $2 Stop and report this; never continue on defaults." >&2
  exit "$1"
}

case $0 in
  */*) resolver_dir=${0%/*} ;;
  *) resolver_dir=. ;;
esac
case ${resolver_dir##*/} in
  templates)
    if [ ! -r "$resolver_dir/check-dependencies.sh" ]; then
      stop 15 "the installed resolve-config capability is incomplete. Restore the standalone skill."
    fi
    sh "$resolver_dir/check-dependencies.sh" "$resolver_dir/.." --core-only ||
      stop 15 "the installed resolve-config capability could not be validated."
    ;;
esac

mode=config key= default= defaulted= repo=
only() {
  [ "$mode" = config ] || usage "--$1 and --$mode are two questions; ask one per call"
  mode=$1
}
while :; do
  case ${1:-} in
  --explain | --with-provenance | --attended)
    only "${1#--}"
    shift
    ;;
  --get)
    only get
    [ -n "${2:-}" ] || usage "--get needs a key, such as work.branch"
    key=$2
    shift 2
    ;;
  --default)
    [ $# -ge 2 ] || usage "--default needs a value"
    default=$2 defaulted=1
    shift 2
    ;;
  --repo)
    [ -n "${2:-}" ] || usage "--repo needs a directory"
    repo=$2
    shift 2
    ;;
  -*) usage "unknown option $1" ;;
  *) break ;;
  esac
done
[ -z "$defaulted" ] || [ "$mode" = get ] || usage "--default goes with --get"
[ "$mode" != attended ] || default=true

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

no_profile() {
  echo "resolve-config: TITUSKIRCH_SKILLS_PROFILE names no profile '$TITUSKIRCH_SKILLS_PROFILE'" >&2
  stop 11 "the profile this run was started with does not exist, so its settings are unknown."
}

if [ -z "$global$config$localfile" ]; then
  [ -z "${TITUSKIRCH_SKILLS_PROFILE:-}" ] || no_profile
  [ -z "$default" ] || printf '%s\n' "$default"
  exit 0
fi
if ! command -v jq >/dev/null 2>&1; then
  cat >&2 <<'EOF'
resolve-config: jq is not installed. Install it, then run this again:
  Windows: winget install jqlang.jq
  macOS:   brew install jq
  Linux:   sudo apt-get install jq, or the same package through dnf, pacman, zypper or apk
EOF
  stop 10 "this repo or user has a skills config, and reading it takes jq."
fi

# A native Windows jq ends its lines in CRLF, and the CR stays in every value read below. `-b`
# turns that off; a jq without that option is called as it is.
[ "$(jq -rn '"x"')" = x ] || [ "$(jq -brn '"x"' 2>/dev/null)" != x ] || jq() { command jq -b "$@"; }

# A file that is there has to be one object. An empty one printed nothing, which every
# caller reads as "this repo has no config" and answers with its defaults; two documents
# printed two results. Both are a broken config, and saying so is the only safe answer.
for file in "$global" "$config" "$localfile"; do
  [ -n "$file" ] || continue
  if ! jq -e -s 'length == 1 and (.[0] | type == "object")' "$file" >/dev/null 2>&1; then
    echo "resolve-config: $file is not one JSON object" >&2
    stop 12 "a config file exists and cannot be read; a broken config is not an absent one."
  fi
done

if [ -n "$localfile" ] &&
  git -C "$(dirname "$localfile")" ls-files --error-unmatch -- "$LOCAL_NAME" >/dev/null 2>&1; then
  echo "resolve-config: $localfile is tracked by git; a repo-local config stays uncommitted — untrack it with git rm --cached and ignore it" >&2
  stop 13 "a private config file is refused."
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
  local_keys='[]'
  [ "$layer" != local ] || local_keys=$LOCAL_KEYS
  refused=$(jq -c --argjson keys "$PRIVATE_KEYS" --argjson localKeys "$local_keys" '
    def leaves($path):
      (if $path[0] == "profiles" then $path[2:] else $path end) as $key
      | if any($localKeys[]; . == $key) then $path
        elif (type == "object" or type == "array") and length > 0
        then to_entries[] | .key as $k | .value | leaves($path + [$k]) else $path end;
    # agents.<skill>.<mode>, or one entry of the pair such a mode lists.
    def worker($p): ($p[1:3] | length == 2 and all(type == "string"))
      and (($p | length) == 3 or (($p | length) == 4 and ($p[3] | type) == "number"));
    def designated($p): any(($keys + $localKeys)[]; if . == ["agents"] then $p[0] == "agents" and worker($p) else . == $p end);
    . as $c
    | [ leaves([]) | select(length > 0) as $p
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
    stop 13 "a private config file is refused."
  fi
done

# Check the array as a whole after checking which layer was allowed to set it.
if [ -n "$localfile" ]; then
  invalid=$(jq -r '
    def valid_refs:
      if . == null then true
      elif type != "array" then false
      else length == (unique | length) and all(.[];
        if type == "string" then test("^[^-\\s~^:?*\\[\\\\][^\\s~^:?*\\[\\\\]*\\z")
        else false end)
      end;
    def invalid($path): select(.verifyRefs | valid_refs | not) | $path;
    invalid("verifyRefs"),
    (.profiles | objects | to_entries[] | .key as $name | .value | objects
      | invalid("profiles.\($name).verifyRefs"))' "$localfile")
  if [ -n "$invalid" ]; then
    printf 'resolve-config: %s has invalid repo-local refs:\n%s\n' "$localfile" "$invalid" >&2
    stop 12 "repo-local verifyRefs must be null or a list of unique ref names."
  fi
fi

# No release accepts both names of a renamed lifecycle key. Resolved quietly, the old key
# would be ignored and every skill would fall back to a default string the tracker may
# not have. Only the committed file can hold one: a private layer setting any
# work.labels key was refused above. A skill's old name can stand in all three. A profile
# is checked whether or not it is selected.
for file in "$global" "$config" "$localfile"; do
  [ -n "$file" ] || continue
  renamed=$(jq -r --argjson m "$RENAMED_LABEL_KEYS" '
    [ {at: "work.labels", v: (objects | .work | objects | .labels | objects)},
      (objects | .profiles | objects | to_entries[]
        | {at: "profiles.\(.key).work.labels", v: (.value | objects | .work | objects | .labels | objects)}) ]
    | .[] | .at as $at | .v | keys_unsorted[] | select($m[.] != null)
    | "\($at).\(.) was renamed to \($at).\($m[.])"' "$file")
  # A skill-keyed entry under an old name is an unknown skill, never an alias of the new one.
  renamed_skills=$(jq -r --argjson m "$RENAMED_SKILLS" '
    def keyed($at): [ {at: "\($at)agents", v: (.agents | objects)},
      {at: "\($at)maintainRepo.schedule", v: (.maintainRepo | objects | .schedule | objects)} ];
    [ (objects | keyed("")),
      (objects | .profiles | objects | to_entries[] | .key as $p | .value | objects
        | keyed("profiles.\($p).")) ]
    | flatten | .[] | .at as $at | .v | keys_unsorted[] | select($m[.] != null)
    | "\($at).\(.) names an unknown skill — \(.) was renamed to \($m[.])"' "$file")
  if [ -n "$renamed" ] || [ -n "$renamed_skills" ]; then
    [ -z "$renamed" ] || printf '%s\n' "$renamed" | while IFS= read -r line; do
      echo "resolve-config: $file: $line — rename the key, its value stays" >&2
    done
    [ -z "$renamed_skills" ] || printf '%s\n' "$renamed_skills" | while IFS= read -r line; do
      echo "resolve-config: $file: $line; key the entry by the new name" >&2
    done
    stop 14 "the config uses a name that no longer exists, and no old name is read as its new one."
  fi
done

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
  env) no_profile ;;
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
  # Two files naming different modes for one skill would merge into an entry neither wrote.
  def whole_agents: . as $all
    | reduce ([$all[].v.agents | objects | keys[]] | unique[]) as $skill ($all;
      ($all | map(select(.v | has_path(["agents", $skill]))) | last.layer) as $from
      | map(if .layer != $from and (.v | has_path(["agents", $skill])) then del(.v.agents[$skill]) else . end));
  (($r | body) * ($r | fragment)) as $committed
  | [ {layer: "global", profile: null, v: ($g | body | held($committed))},
    {layer: "repo", profile: null, v: ($r | body)},
    {layer: "local", profile: null, v: ($l | body | held($committed))},
    {layer: "global", profile: $p, v: ($g | fragment | held($committed))},
    {layer: "repo", profile: $p, v: ($r | fragment)},
    {layer: "local", profile: $p, v: ($l | fragment | held($committed))} ]
  | map(.profile |= (if . == "" then null else . end)) | whole_agents as $sources
  | (reduce $sources[].v as $v ({}; . * $v)) as $out
  | if $mode == "config" then $out
    elif $mode == "attended" then $out.attended != false
    elif $mode == "get" then
      ($key / ".") as $k
      | (if $out | has_path($k) then $out | getpath($k) else null end)
      | if . == null then $default | select(. != "")
        else (if type == "array" then .[] else . end) | if type == "string" then . else tojson end end
    else {
      profile: (if $p == "" then null else $p end),
      selectedBy: (if $by == "" then null else $by end),
      keys: [$out | leaves | select(length > 0) as $k
        | {path: $k} + ($sources | map(select(.v | has_path($k))) | last | {layer, profile})]
    } | if $mode == "with-provenance" then . + {config: $out} else . end
    end' -r --arg p "$profile" --arg by "${by:-}" --arg mode "$mode" \
  --arg key "$key" --arg default "$default"
