#!/bin/sh
# Check files without executing providers.
set -eu

[ "$#" -ge 1 ] || { echo 'check-dependencies.sh needs a skill folder' >&2; exit 2; }
consumer=${1%/}
shift
# region dispatch
if [ "${1-}" = --shared-helper ]; then
  helper=$2
  shift 2
  unavailable() {
    printf '%s: unavailable — %s. Restore this installation or use the standalone distribution.\n' "$helper" "$1" >&2
    case $helper in verify-run) exit 3 ;; *) exit 1 ;; esac
  }
  check_runtime() {
    sh "$0" "$consumer" "$@"
  }
  if [ "$helper" = resolve-config ] && [ "${1-}" = --bind ]; then
    shift
    exec sh "$0" "$consumer" "$@"
  fi
  bindings=${TITUSKIRCH_RUNTIME_BINDINGS-}
  [ -n "$bindings" ] ||
    unavailable 'validate the shared runtime with templates/resolve-config.sh --bind before starting'
  entry=$(printf '%s\n' "$bindings" | command -p awk -F '\t' -v key="$helper" '
    $1 == "shared" && $2 == key && !seen[$3]++ { print $3; found++ }
    END { if (found != 1) exit 1 }
  ') || unavailable 'missing shared runtime binding'
  if ! check_runtime --recheck "$bindings" >/dev/null; then
    case "$helper/${1-}" in
      worklock/heartbeat | worklock/release)
        # An unrelated break in the graph cannot swap the provider used for cleanup.
        original_lock=$(printf '%s\n' "$bindings" | command -p awk -F '\t' '
          $1 == "shared" && (($2 == "worklock" && $6 == 2) || ($2 == "resolve-config" && $6 == 3)) &&
            !seen[$2 FS $3 FS $4]++ { print $3 FS $4; count++ }
          END { if (count != 2) exit 1 }
        ') || exit 1
        while IFS="$(printf '\t')" read -r original checksum; do
          [ "$(command -p readlink -f "$original")" = "$original" ] &&
            [ "$(cksum < "$original")" = "$checksum" ] || exit 1
        done << EOF
$original_lock
EOF
        ;;
      *) unavailable 'the validated runtime failed recheck' ;;
    esac
  fi
  case $helper in
    work-loop | worklock)
      checker=$(command -p readlink -f "$0") || unavailable 'dependency checker is missing'
      checker_sum=$(printf '%s\n' "$bindings" | command -p awk -F '\t' -v path="$checker" '
        $1 == "file" && $3 == path { print $4; found = 1; exit }
        END { exit !found }
      ') || unavailable 'dependency checker is absent from the binding'
      case $consumer in /*) ;; *) consumer=$PWD/$consumer ;; esac
      TITUSKIRCH_RUNTIME_CHECKER="$consumer/templates/check-dependencies.sh"
      TITUSKIRCH_RUNTIME_CHECKER_SUM=$checker_sum
      export TITUSKIRCH_RUNTIME_CHECKER TITUSKIRCH_RUNTIME_CHECKER_SUM
      ;;
  esac
  exec sh "$entry" "$@"
fi
# endregion dispatch
case $consumer in
  */*) scopes=${consumer%/*} ;;
  *) scopes=. ;;
esac
scopes="$scopes
${TITUSKIRCH_RUNTIME_SCOPES-}"
tab=$(printf '\t')
core_only= optional= candidate= explicit= previous= substitutes= inventory=
usage() {
  echo 'Usage: check-dependencies.sh <skill-folder> [--scope <skills-folder> ...] [--optional <binding> [--candidate <selection>]] [--recheck <bindings>]' >&2
  exit 2
}
while [ "$#" -gt 0 ]; do
  case $1 in
    --scope)
      [ "$#" -ge 2 ] || usage
      scopes="$scopes
$2"
      shift 2 ;;
    # region installer
    # Check a proposed registry without copying it.
    --scope-only) scopes=; shift ;;
    --substitute)
      [ "$#" -ge 3 ] || usage
      case "$2$3" in *"$tab"* | *'
'*) usage ;; esac
      substitutes="${substitutes}${2}${tab}${3}
"
      shift 3 ;;
    --provider-index) inventory=1; shift ;;
    # endregion installer
    --optional) [ "$#" -ge 2 ] || usage; optional=$2; shift 2 ;;
    --candidate) [ "$#" -ge 2 ] || usage; candidate=$2; explicit=1; shift 2 ;;
    --recheck) [ "$#" -ge 2 ] || usage; previous=$2; shift 2 ;;
    --core-only | --core-only=3) core_only=1; shift ;;
    *) usage ;;
  esac
done
[ -z "$explicit" ] || [ -n "$optional" ] || usage

# Minimal PATH.
if [ -n "$core_only" ]; then
  awk() { command -p awk "$@"; }
fi

fail() {
  printf '%s: %s. Restore this installation or use the standalone distribution.\n' "$1" "$2" >&2
  exit 1
}

entry_name() {
  awk '
    NR == 1 { if ($0 != "---") exit 1; next }
    /^---$/ { closed=1; exit }
    sub(/^name:[[:space:]]+/, "") {
      sub(/[[:space:]]+$/, "")
      gsub(/^["\047]|["\047]$/, "")
      name=$0
      count++
    }
    END { if (!closed || count != 1 || name !~ /^[a-z0-9]+(-[a-z0-9]+)*$/) exit 1; print name }
  ' "$1/SKILL.md" 2>/dev/null
}

provider_file() (
  file=$1/$2
  [ -f "$file" ] && [ -r "$file" ] || exit 1
  parent=$(cd -P "${file%/*}" 2>/dev/null && pwd -P) || exit 1
  if [ "$parent/${file##*/}" = "$file" ] && [ ! -L "$file" ]; then
    printf '%s\n' "$file"
    exit 0
  fi
  # Preserve relative links.
  anchor=${3:-SKILL.md}
  source=$(command -p readlink -f "$1/$anchor") || exit 1
  target=$(command -p readlink -f "$file") || exit 1
  [ "$target" = "${source%/*}/$2" ] || exit 1
  printf '%s\n' "$target"
)

record() {
  [ -z "$core_only" ] || return 0
  case $3 in *"$tab"* | *'
'*) fail "$4" 'provider paths cannot contain tabs or newlines' ;; esac
  checksum=$(cksum < "$3" 2>/dev/null) || fail "$4" 'provider changed during validation'
  printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$1" "$2" "$3" "$checksum" "$4" "${5--}"
}

manifest() {
  awk -F '\t' -v name="$2" '
    function skill(s) { return s ~ /^[a-z0-9]+(-[a-z0-9]+)*$/ }
    function file(s) { return s ~ /^[a-zA-Z0-9_-][a-zA-Z0-9._\/-]*$/ && s !~ /(^|\/)(\.|\.\.)(\/|$)|\/\// }
    !seen[$1 FS $2]++ {
      if (NR == 1 && $1 == "skill" && $2 == name && NF == 2) { print; next }
      if (NR > 1 && $1 == "required" && NF == 2 && skill($2)) { print; next }
      if (NR > 1 && $1 == "candidate" && NF == 2 && skill($2)) { print; next }
      if (NR > 1 && $1 == "file" && NF == 2 && file($2)) { print; next }
      if (NR > 1 && $1 == "optional" && NF == 4 &&
          $2 ~ /^[A-Za-z][A-Za-z0-9.-]*$/ && skill($3) &&
          ($4 == "sibling" || $4 == "external")) { print; next }
      if (NR > 1 && $1 == "core" && NF == 5 && skill($2) && $3 ~ /^[1-9][0-9]*$/ &&
          (($4 == "standalone" && file($5)) || ($4 == "shared" && skill($5)))) { print; next }
    }
    { exit 1 }
    END { if (!NR) exit 1 }
  ' "$1/dependencies.tsv" 2>/dev/null
}

capability() (
  directory=$1
  capability=$2
  version=$3
  binding=$4
  entry=$5
  index=
  chain="$6 -> $capability"
  wanted="requires $capability interface $version"
  if [ "$binding" != standalone ]; then
    if [ "$binding" = shared ]; then
      wanted="$wanted from $entry"
      directory=$(provider "$entry" "$chain ($wanted)") || exit "$?"
    fi
    index=$(provider_file "$directory" capabilities.tsv capabilities.tsv) ||
      fail "$chain" "$wanted, capability index is missing"
    entry=$(awk -F '\t' -v name="$capability" '
      $1 == name {
        count++
        if (NF != 2 || $2 !~ /^[a-zA-Z0-9_-][a-zA-Z0-9._\/-]*$/ ||
            $2 ~ /(^|\/)(\.|\.\.)(\/|$)|\/\//) exit 1
        print $2
      }
      END { if (count != 1) exit 1 }
    ' "$index") ||
      fail "$chain" "$wanted, capability index is missing, malformed or ambiguous"
    case $binding/$capability in
      shared/work-loop | shared/worklock | shared/verify-run)
        [ "$entry" = "$capability.sh" ] && grep -Fxq "resolve-config${tab}resolve-config.sh" "$index" ||
          fail "$chain" 'shared helpers must adjoin the resolver' ;;
    esac
    # region installer
    if [ "$binding" != inventory ]; then
    # endregion installer
      record file "$capability" "$index" "$chain" || exit "$?"
    # region installer
    fi
    # endregion installer
  fi
  file=$(provider_file "$directory" "$entry" "${index:+capabilities.tsv}") ||
    fail "$chain" "$wanted, capability entry is missing"
  versions=$(awk -v name="$capability" '
    $1 == "#" && $2 == "skill-capability:" && $3 == name {
      count++
      if (NF < 4) exit 1
      for (i=4; i<=NF; i++) {
        if ($i !~ /^[1-9][0-9]*$/ || seen[$i]++) exit 1
        printf "%s%s", (i==4 ? "" : " "), $i
      }
    }
    END { if (count != 1) exit 1 }
  ' "$file" 2>/dev/null) ||
    fail "$chain" "$wanted, version evidence is missing or malformed"
  # region installer
  if [ "$binding" = inventory ]; then
    printf '%s\t%s\t%s\n' "$capability" "$versions" "$file"
    exit 0
  fi
  # endregion installer
  case " $versions " in
    *" $version "*) ;;
    *) fail "$chain" "$wanted, observed $versions" ;;
  esac
  # Matching files can both be old.
  case $runtime/$capability/$version in
    current/resolve-config/3 | current/work-loop/2 | current/worklock/2) ;;
    current/resolve-config/* | current/work-loop/* | current/worklock/*) fail "$chain" "$wanted, incompatible runtime" ;;
  esac
  record "$binding" "$capability" "$file" "$chain" "$version"
)

same_entries() (
  for file in "$1"/* "$1"/.[!.]* "$1"/..?*; do
    [ -e "$file" ] || [ -L "$file" ] || continue
    entry=${file##*/}
    [ "$entry" != evals ] || continue
    [ -e "$2/$entry" ] || exit 1
    source=$(command -p readlink -f "$file") || exit 1
    target=$(command -p readlink -f "$2/$entry") || exit 1
    [ "$source" = "$target" ] || exit 1
  done
)

provider() (
  wanted=$1
  chain=$2
  found=
  while IFS= read -r root; do
    [ -n "$root" ] || continue
    candidate=$root/$wanted
    # region installer
    while IFS="$tab" read -r visible replacement; do
      if [ "$visible" = "$candidate" ]; then
        candidate=$replacement
        break
      fi
    done << EOF
$substitutes
EOF
    # endregion installer
    [ -e "$candidate" ] || [ -L "$candidate" ] || continue
    directory=$(cd -P "$candidate" 2>/dev/null && pwd -P) ||
      fail "$chain" 'incomplete installation'
    if [ -n "$found" ]; then
      [ "$found" = "$directory" ] ||
        { same_entries "$found" "$directory" && same_entries "$directory" "$found"; } ||
        fail "$chain" 'ambiguous installation'
      continue
    fi
    found=$directory
  done << EOF
$scopes
EOF
  [ -n "$found" ] || fail "$chain" 'provider is missing'
  printf '%s\n' "$found"
)

visit() (
  directory=$1
  expected=$2
  chain=$3
  active=$4
  case $active in *"|$expected|"*) fail "$chain" 'required cycle' ;; esac
  active=$active$expected'|'
  skill_file=$(provider_file "$directory" SKILL.md) && [ "$(entry_name "$directory")" = "$expected" ] ||
    fail "$chain" 'SKILL.md is missing, malformed or names a different skill'
  declaration=$(provider_file "$directory" dependencies.tsv) ||
    fail "$chain" 'dependency declaration is missing'
  rows=$(manifest "$directory" "$expected") ||
    fail "$chain" 'dependency declaration is missing or malformed'
  # The pilot calls its resolver directly.
  entries=$(printf '%s\n' "$rows" | awk -F '\t' '
    $1 == "core" && $4 == "shared" { core[$2] = $5 }
    $1 == "core" && $4 == "standalone" { bundled[$2] = $5 }
    $1 == "file" { files[$2] = 1 }
    END {
      split("resolve-config work-loop worklock verify-run", names, " ")
      shared = core[names[2]] || core[names[3]] || core[names[4]] ||
        (core[names[1]] && files["templates/resolve-config.sh"])
      for (i = 1; i <= 4; i++) {
        name = names[i]
        if (i > 1 && core[name] && core[name] != core[names[1]]) exit 1
        path = "templates/" name ".sh"
        print name, path, (files[path] ? 1 : 0), (core[name] && shared ? 1 : 0), (shared ? 1 : 0), (bundled[name] == path ? 1 : 0)
      }
    }') || fail "$chain -> resolve-config" 'shared helpers must use the same provider as the resolver'
  while IFS=' ' read -r key path declared bound shared bundled; do
    installed=$directory/$path
    dispatch='exec sh "$checker" "$skill" --shared-helper "${helper%.sh}" "$@"'
    if [ "$bound" = 1 ]; then
      [ "$declared" = 1 ] && command -p grep -Fxq "$dispatch" "$installed" 2>/dev/null ||
        fail "$chain -> $key" 'shared helper entry is missing or incompatible'
      [ "$key" != resolve-config ] || grep -Fxq 'if [ "${1-}" = --shared-helper ]; then' "$directory/templates/check-dependencies.sh" 2>/dev/null ||
        fail "$chain" 'incompatible shared dependency checker'
    elif [ -e "$installed" ] || [ -L "$installed" ] || [ "$declared" = 1 ]; then
      if [ "$shared" = 1 ] || [ "$bundled" = 0 ] || command -p grep -Fxq "$dispatch" "$installed" 2>/dev/null; then
        fail "$chain -> $key" 'helper binding is missing or incompatible'
      fi
    fi
  done << EOF
$entries
EOF
  record skill "$expected" "$skill_file" "$chain" || exit "$?"
  record file "$expected" "$declaration" "$chain" || exit "$?"
  while IFS="$tab" read -r kind key version binding entry; do
    case $kind in
      core)
        if [ -n "$core_only" ]; then
          case $key in resolve-config) resolved=1 ;; work-loop | worklock | verify-run) ;; *) continue ;; esac
          [ "$binding/$entry" = "standalone/templates/$key.sh" ] ||
            fail "$chain -> $key" 'bundled capability binding is missing or incompatible'
        fi
        capability "$directory" "$key" "$version" "$binding" "$entry" "$chain" || exit "$?"
        ;;
      file)
        [ -z "$core_only" ] || continue
        file=$(provider_file "$directory" "$key") ||
          fail "$chain" "incomplete installation, $key is missing"
        [ "$runtime/$key" != current/templates/worker-guard.py ] ||
          grep -Fxq '# worker-preflight: task-v1' "$file" || fail "$chain" 'incompatible worker guard'
        record file "$expected" "$file" "$chain" || exit "$?"
        ;;
      required)
        [ -z "$core_only" ] || continue
        next="$chain -> $key"
        target=$(provider "$key" "$next") || exit "$?"
        visit "$target" "$key" "$next" "$active" || exit "$?"
        ;;
    esac
  done << EOF
$rows
EOF
  [ -z "$core_only" ] || [ -n "${resolved-}" ] ||
    fail "$chain -> resolve-config" 'bundled resolver declaration is missing'
)

optional_branch() (
  # region optional
  chain="$name -> $optional"
  declaration=$(manifest "$consumer" "$name") || fail "$name" 'optional dependency declaration changed'
  row=$(printf '%s\n' "$declaration" | awk -F '\t' -v key="$optional" '
    $1 == "optional" && $2 == key { print $3 FS $4; count++ }
    END { if (count != 1) exit 1 }
  ') || fail "$name" 'optional binding is undeclared or malformed'
  default=${row%%"$tab"*}
  kind=${row#*"$tab"}
  if [ -z "$explicit" ]; then
    candidate=$default
  else
    case $optional in
      "$default" | work.diagnosingBugs | work.resolveConflicts)
        fail "$chain" 'this binding has a fixed provider' ;;
    esac
  fi
  case $candidate in '' | false | null) return 0 ;; esac
  printf '%s\n' "$candidate" | grep -Eq '^[a-z0-9]+(-[a-z0-9]+)*$' ||
    fail "$chain" 'optional skill selection is malformed'
  case $candidate in *'
'*) fail "$chain" 'optional skill selection is malformed' ;; esac
  directory=$(provider "$candidate" "$chain") || exit "$?"
  skill_file=$(provider_file "$directory" SKILL.md) && [ "$(entry_name "$directory")" = "$candidate" ] ||
    fail "$chain" 'SKILL.md is missing, malformed or names a different skill'
  if awk 'NR > 1 && /^---$/ { exit } /^disable-model-invocation:[[:space:]]*true/ { found=1 } END { exit !found }' "$directory/SKILL.md"; then
    fail "$chain" 'skill disables model invocation'
  fi
  if [ "$candidate" = "$default" ] && [ "$kind" = sibling ] ||
     [ -e "$directory/dependencies.tsv" ] || [ -L "$directory/dependencies.tsv" ] ||
     printf '%s\n' "$declaration" | grep -Fxq "candidate$tab$candidate"; then
    visit "$directory" "$candidate" "$chain" '|'
  else
    record skill "$candidate" "$skill_file" "$chain"
  fi
  exit "$?"
  # endregion optional
  fail "$name" 'optional binding is undeclared or malformed'
)

consumer=$(cd -P "$consumer" 2>/dev/null && pwd -P) || fail 'consumer' 'incomplete installation'
runtime=current
# region installer
# The installer must recognize intact older workflows to protect them during activation.
if [ -z "$core_only" ] && [ ! "$0" -ef "$consumer/templates/check-dependencies.sh" ]; then
  runtime=inspect
fi
if [ -n "$inventory" ]; then
  index=$(provider_file "$consumer" capabilities.tsv capabilities.tsv) ||
    fail "${consumer##*/}" 'capability index is missing'
  names=$(awk -F '\t' '
    NF != 2 || $1 !~ /^[a-z0-9]+(-[a-z0-9]+)*$/ || seen[$1]++ { exit 1 }
    { print $1 }
    END { if (!NR) exit 1 }
  ' "$index") || fail "${consumer##*/}" 'capability index is malformed'
  for key in $names; do
    capability "$consumer" "$key" any inventory '' "${consumer##*/}" || exit "$?"
  done
  exit 0
fi
# endregion installer
name=$(entry_name "$consumer") || fail 'consumer' 'SKILL.md is missing or malformed'
required_plan=$(visit "$consumer" "$name" "$name" '|') || exit "$?"
[ -z "$core_only" ] || exit 0
optional_plan=
if [ -n "$optional" ]; then
  LC_ALL=C printf '%s\n' "$optional" | grep -Eq '^[A-Za-z][A-Za-z0-9.-]*$' ||
    fail "$name" 'optional binding is malformed'
  optional_plan=$(optional_branch) || exit "$?"
fi
normalize_plan() {
  awk -F '\t' '
  # region installer
  ($1=="skill" && $2~/^(implement|review|refine)-issue-queue$/) ||
  ($1=="file" && ($3~/\/worker-guard\.py$/ ||
    ($3~/\/REFERENCE\.md$/ && $2~/^(implement-issue|refine-issue|supervise-repo|maintain-repo|design-brand)$/))) {
    marker = $3~/\.py$/ ? "# worker-preflight: task-v1" : "<!-- worker-preflight: task-v1 -->"
    current=0
    while ((ok=getline line < $3)>0) {
      sub(/\r$/, "", line)
      if (line==marker) {current=1; break}
    }
    close($3)
    if (ok<0 || (launch && current!=generation)) {
      print $5 ": incompatible worker guard"
      exit 1
    }
    launch=1
    generation=current
  }
  ($1 == "shared" || $1 == "standalone") && $2 ~ /^(resolve-config|work-loop|worklock)$/ {
    legacy = $6 < ($2 == "resolve-config" ? 3 : 2)
    if (first && old != legacy) {
      print first " and " $5 ": incompatible runtime generations"
      exit 1
    }
    first = $5
    old = legacy
  }
  # endregion installer
  $1 == "shared" {
    if ($2 in provider && provider[$2] != $3) {
      printf "%s and %s: conflicting bindings for %s interfaces %s and %s\n", chain[$2], $5, $2, version[$2], $6
      exit 1
    }
    provider[$2]=$3
    chain[$2]=$5
    version[$2]=$6
  }
  NF && !seen[$1 FS $2 FS $3 FS $4 FS $6]++ { print }
  '
}
plan=$(printf '%s\n%s\n' "$required_plan" "$optional_plan" | normalize_plan) ||
  fail "$(printf '%s\n' "$plan" | tail -n 1)" 'incompatible bindings'
if [ -n "$previous" ] && [ "$previous" != "$plan" ]; then
  # region optional
  [ -n "$optional" ] && [ "$previous" = "$(printf '%s\n' "$required_plan" | normalize_plan)" ] ||
  # endregion optional
    fail "$name" 'a validated provider changed during the run'
fi
printf '%s\n' "$plan"
