#!/bin/sh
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
  printf '%s: %s. Reinstall or use standalone.\n' "$1" "$2" >&2
  exit "${3-1}"
}

lines() { printf '%s\n' "$@"; }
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
  bound() { lines "$bindings" | command -p awk -F '\t' "$@"; }
  entry=$(bound -v key="$helper" '
    $1 == "shared" && $2 == key && !seen[$3]++ { print $3; found++ }
    END { if (found != 1) exit 1 }
  ') || unavailable 'missing shared runtime binding'
  if ! sh "$0" "$consumer" --recheck "$bindings" >/dev/null; then
    case "$helper/${1-}" in
      # region cleanup
      worklock/heartbeat | worklock/release)
        # Cleanup requires both original providers.
        originals=$(bound '
          $1 == "shared" && (($2 == "worklock" && $6 == 4) || ($2 == "resolve-config" && $6 == 4)) &&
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
      # endregion cleanup
      *) unavailable 'runtime recheck failed' ;;
    esac
  fi
  case $helper in
    resolve-config | verify-run) ;;
    # region guard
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
    # endregion guard
    *) unavailable 'unsupported helper' ;;
  esac
  exec sh "$entry" "$@"
fi
# endregion dispatch
scopes=${consumer%/*}
[ "$scopes" != "$consumer" ] || scopes=.
scopes="$scopes
${TITUSKIRCH_RUNTIME_SCOPES-}"
core_only= optional= previous=
# region optional
candidate= explicit=
# endregion optional
# region external
external_roots=
# endregion external
# region installer
substitutes= inventory=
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
      # PATH may lack awk.
      awk() { command -p awk "$@"; }
      core_only=1; shift; continue ;;
  esac
  [ "$#" -ge 2 ] || usage
  case $1 in
    --scope) scopes="$scopes
$2" ;;
    # region installer
    --external-roots) external_roots=$2 ;;
    # endregion installer
    --optional) optional=$2 ;;
    # region optional
    --candidate) candidate=$2; explicit=1 ;;
    # endregion optional
    --recheck) previous=$2 ;;
    *) usage ;;
  esac
  shift 2
done
# region optional
[ -z "$explicit" ] || [ -n "$optional" ] || usage
# endregion optional

full() { [ -z "$core_only" ]; }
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
      name = /^".*"$/ || /^\047.*\047$/ ? substr($0,2,length($0)-2) : $0
      count++
    }
    END { if (!closed || count != 1 || !skill(name)) exit 1; print name }
  ' "$dir/SKILL.md" 2>/dev/null
}

skill_entry() {
  skill_file=$(payload SKILL.md) && [ "$(entry_name)" = "$1" ] ||
    reject 'SKILL.md is missing, malformed or names another skill'
}

provider_file() (
  file=$1/$2
  [ -f "$file" ] && [ -r "$file" ] || exit 1
  if [ -L "$file" ] || [ "$(physical_dir "${file%/*}")" != "${file%/*}" ]; then
    source=$(real_path "$1/${3:-SKILL.md}") || exit 1
    file=$(real_path "$file") || exit 1
    [ "$file" = "${source%/*}/$2" ] || exit 1
  fi
  lines "$file"
)

payload() { provider_file "$dir" "$@"; }

record() {
  full || return 0
  # region installer
  [ -z "$inventory" ] || return 0
  # endregion installer
  case $3 in *"$tab"* | *'
'*) fail "$4" 'tab or newline in provider path' ;; esac
  checksum=$(cksum < "$3" 2>/dev/null) || fail "$4" 'provider changed during validation'
  printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$1" "$2" "$3" "$checksum" "$4" "${5--}" || exit
}

manifest() {
  awk -F '\t' -v name="$1" "$schema"'
    NR == 1 { if ($0 != "skill" FS name) exit 1; print; next }
    seen[$1 FS $2]++ { exit 1 }
    # region external
    name == "supervise-workspace" && $0 == "required-external" FS "forgemap" { print; next }
    END { if (name == "supervise-workspace" && !seen["required-external" FS "forgemap"]) exit 1 }
    # endregion external
    # region closure
    $1 ~ /^(required|candidate)$/ && NF == 2 && skill($2) ||
    $1 == "optional" && NF == 4 && $2 ~ /^[A-Za-z][A-Za-z0-9.-]*$/ &&
      skill($3) && $4 ~ /^(sibling|external)$/ ||
    # endregion closure
    $1 == "file" && NF == 2 && file($2) ||
    $1 == "core" && NF == 5 && skill($2) && $3 ~ /^[1-9][0-9]*$/ &&
      (($4 == "standalone" && file($5)) || ($4 == "shared" && skill($5))) { print; next }
    { exit 1 }
    END { if (!NR) exit 1 }
  ' "$dir/dependencies.tsv" 2>/dev/null
}

capability() (
  index=
  chain="$1 -> $key"
  wanted="requires $key interface $version"
  mismatch() { reject "$wanted, $1"; }
  if [ "$binding" = shared ]; then
    wanted="$wanted from $entry"
    dir=$(provider "$entry" "$chain ($wanted)") || exit
    # region installer
  fi
  # Inventory reads the same index directly from the supplied directory.
  if [ "$binding" != standalone ]; then
    # endregion installer
    index=$(payload capabilities.tsv capabilities.tsv) &&
    entry=$(awk -F '\t' -v name="$key" "$schema"'
      $1 == name {
        if (NF != 2 || !file($2)) exit 1
        print $2; count++
      }
      END { if (count != 1) exit 1 }
    ' "$index") || mismatch "capability index is missing, malformed or ambiguous"
    case $binding/$key in
      shared/work-loop|shared/worklock|shared/verify-run)
        [ "$entry" = "$key.sh" ] && grep -Fxq "resolve-config${tab}resolve-config.sh" "$index" ||
          reject 'shared helpers must adjoin the resolver' ;;
    esac
    record file "$key" "$index" "$chain"
  fi
  file=$(payload "$entry" "${index:+capabilities.tsv}") ||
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
  [ "$version" = "$current" ] || mismatch "incompatible runtime"
  case $key/$version in
    resolve-config/[34])
      command -p grep -Fq " --core-only=$version)" "$checker" 2>/dev/null ||
        fail "$1" 'incompatible dependency checker' ;;
  esac
  record "$binding" "$key" "$file" "$chain" "$version"
)

same_entries() (
  for file in "$1"/* "$1"/.[!.]* "$1"/..?*; do
    entry=${file##*/}
    [ "$entry" != evals ] && present "$file" || continue
    [ -e "$2/$entry" ] || exit 1
    source=$(real_path "$file") && target=$(real_path "$2/$entry") &&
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
    dir=$(physical_dir "$candidate") || reject 'incomplete installation'
    : "${found:=$dir}"
    [ "$found" = "$dir" ] && continue
    same_entries "$found" "$dir" && same_entries "$dir" "$found" ||
      reject 'ambiguous installation'
  done << EOF
$scopes
EOF
  [ -n "$found" ] || reject 'provider is missing'
  lines "$found"
)

# region external
external() (
  chain=$1
  scopes=${external_roots:-$scopes}
  reject() {
    printf '%s: %s. Enable one local forgemap skill for model use.\n' "$chain" "$1" >&2
    exit 1
  }
  dir=$(provider "$2" "$chain") || exit
  skill_entry "$2"
  enabled() {
    awk -v front="$2" '
      front && NR > 1 && /^---$/ { exit }
      front && sub(/^description:[ \t]+/,"") {
        if (tolower($0) !~ /^((null|~|["\047 \t]*)[ \t]*($|#)|"[^"]*$|\047[^\047]*$)/) described++
        next
      }
      END { if (front && described != 1) exit 1 }
      { sub(/(^|[ \t])#.*/, "") }
      /^[ \t]*["\047]?disable-model-invocation["\047]?[ \t]*:/ &&
        tolower($0) !~ /:[ \t]+false[ \t]*$/ { exit 1 }
      /(opencode\/autoinvoke|allow_implicit_invocation)["\047]?[ \t]*:/ &&
        tolower($0) !~ /:[ \t]+true[ \t]*$/ { exit 1 }
    ' "$1" || reject 'skill disables model invocation'
  }
  enabled "$skill_file" 1
  record external "$2" "$skill_file" "$chain"
  if present "$dir/agents/openai.yaml"; then
    file=$(payload agents/openai.yaml) || reject 'invalid invocation policy'
    enabled "$file" 0
    record file "$2" "$file" "$chain"
  fi
)

# endregion external
visit() (
  dir=$1
  expected=$2
  chain=$3
  # region closure
  [ -n "$dir" ] || dir=$(provider "$expected" "$chain") || exit
  case $4 in *"|$expected|"*) reject 'required cycle' ;; esac
  # endregion closure
  skill_entry "$expected"
  declaration=$(payload dependencies.tsv) &&
    rows=$(manifest "$expected") || reject 'dependency declaration is missing or malformed'
  # Pilot reads the core directly.
  entries=$(lines "$rows" | awk -F '\t' '
    $4 == "shared" { core[$2] = $5 }
    $4 == "standalone" { bundled[$2] = $5 }
    $1 == "file" { files[$2] = 1 }
    END {
      split("resolve-config work-loop worklock verify-run", keys, " ")
      shared = core[keys[2]] || core[keys[3]] || core[keys[4]] ||
        (core[keys[1]] && "templates/resolve-config.sh" in files)
      for (i=1; i<=4; i++) {
        k = keys[i]
        if (core[k] && core[k] != core[keys[1]]) exit 1
        path = "templates/" k ".sh"
        print k, path, (path in files), (core[k] && shared), (!shared && bundled[k] == path)
      }
    }') || fail "$chain -> resolve-config" 'shared helpers must use the resolver provider'
  checker=$dir/templates/check-dependencies.sh
  incompatible() { fail "$chain -> $key" "$1 is missing or incompatible"; }
  dispatch() {
    command -p grep -Fxq 'exec sh "$checker" "$skill" --shared-helper "${helper%.sh}" "$@"' "$installed" 2>/dev/null
  }
  while IFS=' ' read -r key path declared bound bundled; do
    installed=$dir/$path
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
  record skill "$expected" "$skill_file" "$chain"
  record file "$expected" "$declaration" "$chain"
  need_resolver=$core_only
  while IFS="$tab" read -r kind key version binding entry; do
    case $kind/$core_only in
      core/*)
        case $key in
          resolve-config) current=4; need_resolver= ;;
          work-loop | worklock) current=4 ;;
          verify-run) current=1 ;;
          *) full || continue; current=$version ;;
        esac
        full || [ "$binding/$entry" = "standalone/templates/$key.sh" ] ||
          incompatible 'bundled capability binding'
        capability "$chain" || exit
        ;;
      file/)
        file=$(payload "$key") ||
          reject "incomplete installation, $key is missing"
        record file "$expected" "$file" "$chain"
        ;;
      # region external
      required-external/) external "$chain -> $key" "$key" || exit ;;
      # endregion external
      # region closure
      required/) visit '' "$key" "$chain -> $key" "$4$expected|" || exit ;;
      # endregion closure
    esac
  done << EOF
$rows
EOF
  [ -z "$need_resolver" ] || fail "$chain -> resolve-config" 'bundled resolver declaration is missing'
)

optional_branch() (
  # region optional
  lines "$optional" | LC_ALL=C grep -Eq '^[A-Za-z][A-Za-z0-9.-]*$' ||
    fail "$name" 'optional binding is malformed'
  chain="$name -> $optional"
  declaration=$(manifest "$name") || fail "$name" 'optional dependency declaration changed'
  default=
  while IFS="$tab" read -r kind key target source; do
    [ "$kind/$key" = "optional/$optional" ] || continue
    default=$target
    break
  done << EOF
$declaration
EOF
  [ -n "$default" ] || fail "$name" 'optional binding is undeclared'
  case $explicit/$optional in
    /*) candidate=$default ;;
    1/"$default" | 1/work.diagnosingBugs | 1/work.resolveConflicts)
      reject 'this binding has a fixed provider' ;;
  esac
  case $candidate in '' | false | null) return 0 ;; esac
  lines "$candidate" | awk "$schema"'!skill($0) { exit 1 } END { if (NR != 1) exit 1 }' ||
    reject 'optional skill selection is malformed'
  dir=$(provider "$candidate" "$chain") || exit
  skill_entry "$candidate"
  if awk 'NR > 1 && /^---$/ { exit } /^disable-model-invocation:[[:space:]]*true/ { found=1 } END { exit !found }' "$dir/SKILL.md"; then
    reject 'skill disables model invocation'
  fi
  if [ "$candidate" = "$default" ] && [ "$source" = sibling ] ||
     present "$dir/dependencies.tsv" ||
     lines "$declaration" | grep -Fxq "candidate$tab$candidate"; then
    visit "$dir" "$candidate" "$chain" '|'
  else
    record skill "$candidate" "$skill_file" "$chain"
  fi
  exit
  # endregion optional
  fail "$name" 'optional binding is undeclared'
)

dir=$(physical_dir "$consumer") || fail 'consumer' 'incomplete installation'
# region closure
runtime=current
# endregion closure
# region installer
# Inspect older installs without activating them.
if full && [ ! "$0" -ef "$dir/templates/check-dependencies.sh" ]; then
  runtime=inspect
fi
if [ -n "$inventory" ]; then
  chain=${dir##*/}
  binding=inventory
  version=any
  index=$(payload capabilities.tsv capabilities.tsv) || reject 'capability index is missing'
  names=$(awk -F '\t' "$schema"'
    NF != 2 || !skill($1) || seen[$1]++ { exit 1 }
    { print $1 }
    END { if (!NR) exit 1 }
  ' "$index") || reject 'capability index is malformed'
  for key in $names; do
    capability "$chain" || exit
  done
  exit 0
fi
# endregion installer
name=$(entry_name) || fail 'consumer' 'SKILL.md is missing or malformed'
plan=$(visit "$dir" "$name" "$name" '|') || exit
full || exit 0
extra=
[ -z "$optional" ] || extra=$(optional_branch) || exit
# region closure
required=$plan
normalize_plan() {
  lines "$@" | awk -F '\t' -v mode="$runtime" '
  # region visit
  $1=="skill" && ($2=="supervise-workspace" || ($2=="supervise-repo" && mode=="current")) { needs_visit=1 }
  $1=="file" && $2=="supervise-repo" && $3~/\/visit\.py$/ { visit=1 }
  (($1=="skill" || ($1=="file" && $3~/\/(REFERENCE\.md|visit\.py)$/)) && $2=="supervise-repo") ||
  (($1=="shared" || $1=="standalone") && $2=="worklock") ||
  ($1=="file" && $3~/\/(project-store|worker-guard)\.py$/) {
    found=0
    while ((getline line < $3)>0) {
      sub(/\r$/, "", line)
      if (line~/^(#|<!--) workspace-visit:/) {
        found=(line=="# workspace-visit: 1" || line=="<!-- workspace-visit: 1 -->")
        break
      }
    }
    close($3)
    if (!found) stale=$5
    if ($2=="worklock") supervisor_lock=1
  }
  END {
    if (!rejected && (needs_visit || visit) && (!visit || !supervisor_lock || stale)) {
      print stale, "incompatible workspace visit helpers"
      exit 1
    }
  }
  # endregion visit
  # region worker
  ($1=="skill" && $2~/^(implement|review|refine)-issue-queue$/) ||
  ($1=="file" && ($3~/\/worker-guard\.py$/ ||
    ($3~/\/(REFERENCE|COORDINATION)\.md$/ && $2~/^((implement|review|refine)-issue|supervise-(repo|workspace)|maintain-repo|design-brand)$/))) {
    marker = $3~/\.py$/ ? "# worker-preflight: task-v3" : "<!-- worker-preflight: task-v3 -->"
    # These three keep the recipe in COORDINATION.md. A marker in REFERENCE.md is an older release.
    moved = $3~/\/REFERENCE\.md$/ && $2~/-issue$/
    current=0
    while ((ok=getline line < $3)>0) {
      sub(/\r$/, "", line)
      if(line==marker && !moved){current=1;break}
      if(line~/^(#|<!--) worker-preflight:/){ok=-1;break}
    }
    close($3)
    if (ok<0 || (!moved && ((!current && mode=="current") || (launch && current!=protocol)))) {
      rejected=1
      print $5 ": incompatible worker guard"
      exit 1
    }
    if (!moved) {
      launch=1
      protocol=current
    }
  }
  # endregion worker
  # region installer
  ($1 == "shared" || $1 == "standalone") && $2 ~ /^(resolve-config|work-loop|worklock)$/ {
    # Work helpers before 4 lag by one. Resolvers 1 and 2 coexist.
    generation = $6 + ($2 != "resolve-config" && $6 < 4)
    if ($2 != "resolve-config") {
      if (helpers && helpers != $6) generation = -1
      helpers = $6
    }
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
      print chain[$2], "and", $5 ": conflicting bindings for", $2, "interfaces", version[$2], "and", $6
      exit 1
    }
    provider[$2]=$3
    chain[$2]=$5
    version[$2]=$6
  }
  NF && !seen[$1 FS $2 FS $3 FS $4 FS $6]++ { print }
  '
}
plan=$(normalize_plan "$required" "$extra") ||
  fail "$(lines "$plan" | tail -n 1)" 'incompatible bindings'
# endregion closure
if [ -n "$previous" ] && [ "$previous" != "$plan" ]; then
  # region optional
  [ -n "$optional" ] && [ "$previous" = "$(normalize_plan "$required")" ] ||
  # endregion optional
    fail "$name" 'a validated provider changed during the run'
fi
lines "$plan"
