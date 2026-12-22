#!/bin/sh
# Validate without loading providers or config.
set -eu

usage() {
  echo 'Usage: check-dependencies.sh SKILL [--scope DIR ...] [--optional KEY [--candidate NAME]] [--recheck PLAN]' >&2
  exit 2
}
[ "$#" -ge 1 ] || usage
consumer=${1%/}
shift
tab=$(printf '\t')
fail() {
  printf '%s: %s. Restore this installation or use standalone.\n' "$1" "$2" >&2
  exit "${3-1}"
}

real_path() { command -p readlink -f "$1"; }
# region dispatch
if [ "${1-}" = --shared-helper ]; then
  helper=$2
  shift 2
  unavailable() {
    status=1
    [ "$helper" != verify-run ] || status=3
    fail "$helper" "unavailable — $1" "$status"
  }
  if [ "$helper" = resolve-config ] && [ "${1-}" = --bind ]; then
    shift
    exec sh "$0" "$consumer" "$@"
  fi
  bindings=${TITUSKIRCH_RUNTIME_BINDINGS-}
  [ -n "$bindings" ] ||
    unavailable 'validate the shared runtime with templates/resolve-config.sh --bind before starting'
  bound() { printf '%s\n' "$bindings" | command -p awk -F '\t' "$@"; }
  entry=$(bound -v key="$helper" '
    $1 == "shared" && $2 == key && !seen[$3]++ { print $3; found++ }
    END { if (found != 1) exit 1 }
  ') || unavailable 'missing shared runtime binding'
  if ! sh "$0" "$consumer" --recheck "$bindings" >/dev/null; then
    case "$helper/${1-}" in
      worklock/heartbeat | worklock/release)
        # Cleanup requires both original providers.
        originals=$(bound '
          $1 == "shared" && (($2 == "worklock" && $6 == 3) || ($2 == "resolve-config" && $6 == 4)) &&
            !seen[$2 FS $3 FS $4]++ { print $3 FS $4; count++ }
          END { if (count != 2) exit 1 }
        ') || exit 1
        while IFS="$tab" read -r path checksum; do
          [ "$(real_path "$path")" = "$path" ] &&
            [ "$(cksum < "$path")" = "$checksum" ] || exit 1
        done << EOF
$originals
EOF
        ;;
      *) unavailable 'runtime recheck failed' ;;
    esac
  fi
  case $helper in
    work-loop | worklock)
      checker=$(real_path "$0") || unavailable 'dependency checker is missing'
      checker_sum=$(bound -v path="$checker" '
        $1 == "file" && $3 == path { print $4; found = 1; exit }
        END { exit !found }
      ') || unavailable 'dependency checker not bound'
      case $consumer in /*) ;; *) consumer=$PWD/$consumer ;; esac
      export TITUSKIRCH_RUNTIME_CHECKER="$consumer/templates/check-dependencies.sh"
      export TITUSKIRCH_RUNTIME_CHECKER_SUM="$checker_sum"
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
core_only= optional= candidate= explicit= previous= inventory=
# region installer
substitutes=
# endregion installer
while [ "$#" -gt 0 ]; do
  case $1 in
    # region installer
    --scope-only) scopes=; shift; continue ;;
    --substitute)
      [ "$#" -ge 3 ] || usage
      case "$2$3" in *"$tab"* | *'
'*) usage ;; esac
      substitutes="${substitutes}${2}${tab}${3}
"
      shift 3; continue ;;
    --provider-index) inventory=1; shift; continue ;;
    # endregion installer
    --core-only | --core-only=4)
      # Bundled helpers may lack awk on PATH.
      awk() { command -p awk "$@"; }
      core_only=1; shift; continue ;;
  esac
  [ "$#" -ge 2 ] || usage
  case $1 in
    --scope) scopes="$scopes
$2" ;;
    --optional) optional=$2 ;;
    --candidate) candidate=$2; explicit=1 ;;
    --recheck) previous=$2 ;;
    *) usage ;;
  esac
  shift 2
done
[ -z "$explicit" ] || [ -n "$optional" ] || usage

present() { [ -e "$1" ] || [ -L "$1" ]; }
reject() { fail "$chain" "$1"; }
physical_dir() { cd -P "$1" 2>/dev/null && pwd -P; }

schema='
  function skill(s) { return s ~ /^[a-z0-9]+(-[a-z0-9]+)*$/ }
  function file(s) { return s ~ /^[a-zA-Z0-9_-][a-zA-Z0-9._\/-]*$/ && s !~ /(^|\/)(\.|\.\.)(\/|$)|\/\// }
'

entry_name() {
  awk "$schema"'
    NR==1 { if ($0!="---") exit 1; next }
    /^---$/ { closed=1; exit }
    sub(/^name:[[:space:]]+/, "") {
      sub(/[[:space:]]+$/, "")
      gsub(/^["\047]|["\047]$/, "")
      name=$0; count++
    }
    END { if (!closed || count != 1 || !skill(name)) exit 1; print name }
  ' "$1/SKILL.md" 2>/dev/null
}

skill_entry() {
  skill_file=$(provider_file "$1" SKILL.md) && [ "$(entry_name "$1")" = "$2" ] ||
    reject 'SKILL.md is missing, malformed or names a different skill'
}

provider_file() (
  file=$1/$2
  [ -f "$file" ] && [ -r "$file" ] || exit 1
  parent=$(physical_dir "${file%/*}") || exit 1
  if [ "$parent/${file##*/}" != "$file" ] || [ -L "$file" ]; then
    # Keep source-relative paths through links.
    source=$(real_path "$1/${3:-SKILL.md}") || exit 1
    file=$(real_path "$file") || exit 1
    [ "$file" = "${source%/*}/$2" ] || exit 1
  fi
  printf '%s\n' "$file"
)

record() {
  [ -z "$core_only$inventory" ] || return 0
  case $3 in *"$tab"* | *'
'*) fail "$4" 'tab or newline in provider path' ;; esac
  checksum=$(cksum < "$3" 2>/dev/null) || fail "$4" 'provider changed during validation'
  printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$1" "$2" "$3" "$checksum" "$4" "${5--}"
}

manifest() {
  awk -F '\t' -v name="$2" "$schema"'
    NR == 1 { if ($1 != "skill" || $2 != name || NF != 2) exit 1; print; next }
    seen[$1 FS $2]++ { exit 1 }
    $1 ~ /^(required|candidate)$/ && NF == 2 && skill($2) ||
    $1 == "file" && NF == 2 && file($2) ||
    $1 == "optional" && NF == 4 && $2 ~ /^[A-Za-z][A-Za-z0-9.-]*$/ &&
      skill($3) && $4 ~ /^(sibling|external)$/ ||
    $1 == "core" && NF == 5 && skill($2) && $3 ~ /^[1-9][0-9]*$/ &&
      (($4 == "standalone" && file($5)) || ($4 == "shared" && skill($5))) { print; next }
    { exit 1 }
    END { if (!NR) exit 1 }
  ' "$1/dependencies.tsv" 2>/dev/null
}

index_file() { provider_file "$directory" capabilities.tsv capabilities.tsv; }

capability() (
  index=
  chain="$chain -> $key"
  wanted="requires $key interface $version"
  mismatch() { reject "$wanted, $1"; }
  if [ "$binding" != standalone ]; then
    if [ "$binding" = shared ]; then
      wanted="$wanted from $entry"
      directory=$(provider "$entry" "$chain ($wanted)") || exit
    fi
    index=$(index_file) || mismatch "capability index is missing"
    entry=$(awk -F '\t' -v name="$key" "$schema"'
      $1 == name {
        if (NF!=2 || !file($2)) exit 1
        print $2; count++
      }
      END { if (count != 1) exit 1 }
    ' "$index") ||
      mismatch "capability index is missing, malformed or ambiguous"
    case $binding/$key in
      shared/work-loop | shared/worklock | shared/verify-run)
        [ "$entry" = "$key.sh" ] && grep -Fxq "resolve-config${tab}resolve-config.sh" "$index" ||
          reject 'shared helpers must adjoin the resolver' ;;
    esac
    record file "$key" "$index" "$chain" || exit
  fi
  file=$(provider_file "$directory" "$entry" "${index:+capabilities.tsv}") ||
    mismatch "capability entry is missing"
  versions=$(awk -v name="$key" '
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
    mismatch "version evidence is missing or malformed"
  # region installer
  if [ "$binding" = inventory ]; then
    printf '%s\t%s\t%s\n' "$key" "$versions" "$file"
    exit 0
  fi
  [ "$runtime" != inspect ] || current=$version
  # endregion installer
  case " $versions " in
    *" $version "*) ;;
    *) mismatch "observed $versions" ;;
  esac
  # Stale providers can match their manifests.
  [ "$version" = "$current" ] || mismatch "incompatible runtime"
  record "$binding" "$key" "$file" "$chain" "$version"
)

same_entries() (
  for file in "$1"/* "$1"/.[!.]* "$1"/..?*; do
    present "$file" || continue
    entry=${file##*/}
    [ "$entry" != evals ] || continue
    [ -e "$2/$entry" ] || exit 1
    source=$(real_path "$file") || exit 1
    target=$(real_path "$2/$entry") || exit 1
    [ "$source" = "$target" ] || exit 1
  done
)

provider() (
  chain=$2
  found=
  while IFS= read -r root; do
    [ -n "$root" ] || continue
    candidate=$root/$1
    # region installer
    while IFS="$tab" read -r visible replacement; do
      [ "$visible" = "$candidate" ] || continue
      candidate=$replacement
      break
    done << EOF
$substitutes
EOF
    # endregion installer
    present "$candidate" || continue
    directory=$(physical_dir "$candidate") || reject 'incomplete installation'
    : "${found:=$directory}"
    if [ "$found" != "$directory" ]; then
      same_entries "$found" "$directory" && same_entries "$directory" "$found" ||
        reject 'ambiguous installation'
    fi
  done << EOF
$scopes
EOF
  [ -n "$found" ] || reject 'provider is missing'
  printf '%s\n' "$found"
)

visit() (
  directory=$1
  expected=$2
  chain=$3
  case $4 in *"|$expected|"*) reject 'required cycle' ;; esac
  skill_entry "$directory" "$expected"
  declaration=$(provider_file "$directory" dependencies.tsv) ||
    reject 'dependency declaration is missing'
  rows=$(manifest "$directory" "$expected") || reject 'dependency declaration is missing or malformed'
  # The pilot calls the shared resolver directly.
  entries=$(printf '%s\n' "$rows" | awk -F '\t' '
    $4 == "shared" { core[$2] = $5 }
    $4 == "standalone" { bundled[$2] = $5 }
    $1 == "file" { files[$2] = 1 }
    END {
      split("resolve-config work-loop worklock verify-run", names, " ")
      shared = core[names[2]] || core[names[3]] || core[names[4]] ||
        (core[names[1]] && "templates/resolve-config.sh" in files)
      for (i = 1; i <= 4; i++) {
        name = names[i]
        if (core[name] && core[name] != core[names[1]]) exit 1
        path = "templates/" name ".sh"
        print name, path, (path in files), (core[name] && shared), (!shared && bundled[name] == path)
      }
    }') || fail "$chain -> resolve-config" 'shared helpers must use the same provider as the resolver'
  checker=$directory/templates/check-dependencies.sh
  incompatible() { fail "$chain -> $key" "$1 is missing or incompatible"; }
  dispatch() {
    command -p grep -Fxq 'exec sh "$checker" "$skill" --shared-helper "${helper%.sh}" "$@"' "$installed" 2>/dev/null
  }
  while IFS=' ' read -r key path declared bound bundled; do
    installed=$directory/$path
    if [ "$bound" = 1 ]; then
      [ "$declared" = 1 ] && dispatch || incompatible 'shared helper entry'
      [ "$key" != resolve-config ] || grep -Fxq 'if [ "${1-}" = --shared-helper ]; then' "$checker" 2>/dev/null ||
        reject 'incompatible shared dependency checker'
    elif present "$installed" || [ "$declared" = 1 ]; then
      [ "$bundled" = 1 ] && ! dispatch || incompatible 'helper binding'
    fi
  done << EOF
$entries
EOF
  record skill "$expected" "$skill_file" "$chain" || exit
  record file "$expected" "$declaration" "$chain" || exit
  need_resolver=$core_only
  while IFS="$tab" read -r kind key version binding entry; do
    case $kind/$core_only in
      core/*)
        case $key in
          resolve-config) current=4; need_resolver= ;;
          work-loop | worklock) current=3 ;;
          verify-run) current=1 ;;
          *) [ -z "$core_only" ] || continue; current=$version ;;
        esac
        [ -z "$core_only" ] || [ "$binding/$entry" = "standalone/templates/$key.sh" ] ||
          incompatible 'bundled capability binding'
        capability || exit
        case $key/$version in
          resolve-config/[34])
            command -p grep -Fq " --core-only=$version)" "$checker" 2>/dev/null ||
              reject 'incompatible dependency checker' ;;
        esac
        ;;
      file/)
        file=$(provider_file "$directory" "$key") ||
          reject "incomplete installation, $key is missing"
        record file "$expected" "$file" "$chain" || exit
        ;;
      required/)
        next="$chain -> $key"
        target=$(provider "$key" "$next") || exit
        visit "$target" "$key" "$next" "$4$expected|" || exit
        ;;
    esac
  done << EOF
$rows
EOF
  [ -z "$need_resolver" ] || fail "$chain -> resolve-config" 'bundled resolver declaration is missing'
)

optional_branch() (
  undeclared() { fail "$name" 'optional binding is undeclared or malformed'; }
  # region optional
  chain="$name -> $optional"
  declaration=$(manifest "$consumer" "$name") || fail "$name" 'optional dependency declaration changed'
  default=
  while IFS="$tab" read -r kind key target source; do
    [ "$kind/$key" = "optional/$optional" ] || continue
    default=$target
    break
  done << EOF
$declaration
EOF
  [ -n "$default" ] || undeclared
  case $explicit/$optional in
    /*) candidate=$default ;;
    1/"$default" | 1/work.diagnosingBugs | 1/work.resolveConflicts)
      reject 'this binding has a fixed provider' ;;
  esac
  case $candidate in '' | false | null) return 0 ;; esac
  printf '%s\n' "$candidate" | awk "$schema"'!skill($0) { exit 1 } END { if (NR != 1) exit 1 }' ||
    reject 'optional skill selection is malformed'
  directory=$(provider "$candidate" "$chain") || exit
  skill_entry "$directory" "$candidate"
  if awk 'NR > 1 && /^---$/ { exit } /^disable-model-invocation:[[:space:]]*true/ { found=1 } END { exit !found }' "$directory/SKILL.md"; then
    reject 'skill disables model invocation'
  fi
  if [ "$candidate" = "$default" ] && [ "$source" = sibling ] ||
     present "$directory/dependencies.tsv" ||
     printf '%s\n' "$declaration" | grep -Fxq "candidate$tab$candidate"; then
    visit "$directory" "$candidate" "$chain" '|'
  else
    record skill "$candidate" "$skill_file" "$chain"
  fi
  exit
  # endregion optional
  undeclared
)

consumer=$(physical_dir "$consumer") || fail 'consumer' 'incomplete installation'
# region installer
# Inspect older installs without activating them.
runtime=current
if [ -z "$core_only" ] && [ ! "$0" -ef "$consumer/templates/check-dependencies.sh" ]; then
  runtime=inspect
fi
if [ -n "$inventory" ]; then
  directory=$consumer
  chain=${consumer##*/}
  binding=inventory
  version=any
  index=$(index_file) || reject 'capability index is missing'
  names=$(awk -F '\t' "$schema"'
    NF != 2 || !skill($1) || seen[$1]++ { exit 1 }
    { print $1 }
    END { if (!NR) exit 1 }
  ' "$index") || reject 'capability index is malformed'
  for key in $names; do
    capability || exit
  done
  exit 0
fi
# endregion installer
name=$(entry_name "$consumer") || fail 'consumer' 'SKILL.md is missing or malformed'
required=$(visit "$consumer" "$name" "$name" '|') || exit
[ -z "$core_only" ] || exit 0
extra=
if [ -n "$optional" ]; then
  LC_ALL=C printf '%s\n' "$optional" | grep -Eq '^[A-Za-z][A-Za-z0-9.-]*$' ||
    fail "$name" 'optional binding is malformed'
  extra=$(optional_branch) || exit
fi
normalize_plan() {
  awk -F '\t' -v mode="$runtime" '
  # region worker
  ($1=="skill" && $2~/^(implement|review|refine)-issue-queue$/) ||
  ($1=="file" && ($3~/\/worker-guard\.py$/ ||
    ($3~/\/REFERENCE\.md$/ && $2~/^((implement|review|refine)-issue|supervise-repo|maintain-repo|design-brand)$/))) {
    marker = $3~/\.py$/ ? "# worker-preflight: task-v2" : "<!-- worker-preflight: task-v2 -->"
    current=0
    while ((ok=getline line < $3)>0) {
      sub(/\r$/, "", line)
      if(line==marker){current=1;break}
      if(line~/^(#|<!--) worker-preflight:/){ok=-1;break}
    }
    close($3)
    if (ok<0 || (!current && mode=="current") || (launch && current!=protocol)) {
      print $5 ": incompatible worker guard"
      exit 1
    }
    launch=1
    protocol=current
  }
  # endregion worker
  # region installer
  ($1 == "shared" || $1 == "standalone") && $2 ~ /^(resolve-config|work-loop|worklock)$/ {
    # Work helpers lag by one. Resolvers 1 and 2 coexist.
    generation = $6 + ($2 != "resolve-config")
    if (generation == 1) generation = 2
    if (first && old != generation) {
      print first " and " $5 ": incompatible runtime generations"
      exit 1
    }
    first = $5
    old = generation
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
plan=$(printf '%s\n%s\n' "$required" "$extra" | normalize_plan) ||
  fail "$(printf '%s\n' "$plan" | tail -n 1)" 'incompatible bindings'
if [ -n "$previous" ] && [ "$previous" != "$plan" ]; then
  # region optional
  [ -n "$optional" ] && [ "$previous" = "$(printf '%s\n' "$required" | normalize_plan)" ] ||
  # endregion optional
    fail "$name" 'a validated provider changed during the run'
fi
printf '%s\n' "$plan"
