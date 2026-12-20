#!/bin/sh
# The setup skill owns consent. This helper binds it to a specific preview.
set -eu
umask 077
templates=$(CDPATH= cd -- "$(dirname "$0")" && pwd -P)
resolver=$templates/resolve-config.sh

die() { printf 'convert-config: %s\n' "$*" >&2; exit 1; }
usage() {
  die 'usage: convert-config.sh plan LAYER FORMAT SCHEMA | apply LAYER FORMAT TOKEN SCHEMA | status LAYER | complete|restore LAYER TOKEN SCHEMA'
}
exists() { [ -e "$1" ] || [ -L "$1" ]; }
regular() { [ -f "$1" ] && [ ! -L "$1" ]; }
# Global conversions share a receipt even from repos with different object formats.
blob_hash() (
  unset GIT_DIR GIT_WORK_TREE GIT_COMMON_DIR GIT_DEFAULT_HASH
  git -C / hash-object "$@"
)
hash() { blob_hash --no-filters -- "$1"; }
inode() { ls -di "$1" | awk 'NR == 1 { print $1 }'; }
repository_mode() {
  [ "$layer" = repo ] || return 0
  LC_ALL=C ls -ld "$1" | awk '{
    for (i = 2; i <= 8; i += 3)
      printf "%d", (substr($1, i, 1) == "r") * 4 + (substr($1, i+1, 1) == "w") * 2 + (substr($1, i+2, 1) ~ /[xst]/)
  }'
}
fingerprint() { printf '%s\n' "$@" | blob_hash --stdin; }

action=${1:-} layer=${2:-} format= consent= schema=
case $action in
  plan) [ "$#" = 4 ] || usage; format=$3 schema=$4 ;;
  apply) [ "$#" = 5 ] || usage; format=$3 consent=$4 schema=$5 ;;
  status) [ "$#" = 2 ] || usage ;;
  complete|restore) [ "$#" = 4 ] || usage; consent=$3 schema=$4 ;;
  *) usage ;;
esac
case $action:$format in plan:json|plan:yaml|plan:yml|apply:json|apply:yaml|apply:yml|status:|complete:|restore:) ;; *) usage ;; esac

repo=$(git rev-parse --show-toplevel 2>/dev/null) || repo=
case $layer in
  global)
    base=${XDG_CONFIG_HOME:-${HOME:+$HOME/.config}}
    [ -n "$base" ] || die 'no global config directory'
    directory=$base/tituskirch-skills name=config
    ;;
  repo|local)
    [ -n "$repo" ] || die 'no repository worktree'
    common=$(git rev-parse --path-format=absolute --git-common-dir)
    directory=$repo name=.tituskirch-skills
    if [ "$layer" = local ]; then
      directory=$(git worktree list --porcelain | awk 'NR == 1 { dir = substr($0, 10) } NR == 2 && $0 != "bare" { print dir }')
      name=.tituskirch-skills.local
    fi
    ;;
  *) usage ;;
esac
directory=$(CDPATH= cd -- "${directory:?no main worktree}" && pwd -P) || die 'cannot find the selected layer'
stem=$directory/$name
case $layer in
  global) storage=$(dirname "$directory")/.tituskirch-skills-conversion ;;
  *) storage=$common/tituskirch-skills/config-conversion ;;
esac
space=$storage/$(fingerprint "$stem")
pending=$space/pending
scratch=$(mktemp -d "${TMPDIR:-/tmp}/skills-convert.XXXXXXXX")
guard=
cleanup() {
  [ -z "$guard" ] || rmdir "$guard"
  rm -rf "$scratch"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM

scan() {
  for ext in json yaml yml; do
    if exists "$stem.$ext"; then printf '%s\n' "$stem.$ext"; fi
  done
}
same() { jq -ne --slurpfile first "$1" --slurpfile second "$2" '$first == $second' >/dev/null 2>&1; }
decode() {
  sh "$resolver" --document --format "$2" "$1" >"$3" 2>"$scratch/error" ||
    die "$4 is refused by the resolver"
}
effective() {
  if [ "$#" -eq 1 ]; then
    sh "$resolver" --with-provenance ${repo:+--repo "$repo"} >"$1" 2>"$scratch/error"
  else
    sh "$resolver" --with-provenance ${repo:+--repo "$repo"} \
      --replace-layer "$layer" --format "$3" "$2" >"$1" 2>"$scratch/error"
  fi
}
validate() {
  jq -e -L "$templates" --slurpfile schema "$schema" '
    include "config-schema";
    ($schema | length) == 1 and valid($schema[0]; $schema[0])
  ' "$1" >/dev/null 2>&1 || die "$2 fails the config schema"
}
git_at() (
  unset GIT_DIR GIT_WORK_TREE GIT_COMMON_DIR GIT_INDEX_FILE
  git -C "$@"
)
in_worktree() { git_at "$1" rev-parse --show-toplevel >/dev/null 2>&1; }
global_storage() {
  [ "$layer" = global ] || return 0
  for location in "$(dirname "$storage")" "$storage" "$space"; do
    [ ! -L "$location" ] || die "global recovery path $location is a symlink"
    if [ -d "$location" ] && in_worktree "$location"; then
      die "global recovery location $storage must be outside a Git worktree"
    fi
  done
}
private_path() {
  case $layer in
    repo) return 0 ;;
    global) in_worktree "$directory" || return 0 ;;
  esac
  if git_at "$directory" ls-files --error-unmatch -- "${1##*/}" >/dev/null 2>&1; then
    die "$1 is tracked"
  fi
  git_at "$directory" check-ignore -q -- "${1##*/}" || die "$1 must be ignored first"
}

# Quote keys and strings. Render only block collections and scalar spellings the resolver accepts.
render() {
  if [ "$format" = json ]; then jq . "$scratch/source.json"; return; fi
  jq -r '
    def indent($depth): "  " * $depth // "";
    def quote: @json | gsub("[\u007f-\u0084\u0086-\u009f]"; . as $character
      | ($character | explode[0]) as $code
      | "0123456789abcdef" as $hex
      | "\\u00" + $hex[($code/16|floor):($code/16|floor)+1] + $hex[$code%16:($code%16)+1]);
    def yaml($depth):
      def item($prefix):
        if (type == "object" or type == "array") and length > 0 then
          $prefix, yaml($depth + 1)
        else $prefix + " " + (if type == "string" then quote else @json end) end;
      indent($depth) as $pad
      | if type == "object" and length > 0 then to_entries[]
          | ($pad + (.key | quote) + ":") as $prefix | .value | item($prefix)
        elif type == "array" and length > 0 then .[] | item($pad + "-")
        else $pad + (if type == "string" then quote else @json end) end;
    yaml(0)
  ' "$scratch/source.json"
}

prepare() {
  original=$1
  decode "$original" "${source##*.}" "$scratch/source.json" "$source"
  validate "$scratch/source.json" "$source"
  render >"$scratch/render"
  decode "$scratch/render" "$format" "$scratch/destination.json" "$destination"
  validate "$scratch/destination.json" "$destination"
  same "$scratch/source.json" "$scratch/destination.json" || die "format changes typed settings between $source and $destination"
  effective "$scratch/baseline" "$original" "${source##*.}" ||
    die "$source or another layer is refused by the resolver"
  effective "$scratch/candidate" "$scratch/render" "$format" ||
    die "$destination or another layer is refused by the resolver"
  same "$scratch/baseline" "$scratch/candidate" || die "format changes effective settings or provenance between $source and $destination"
}

plan() {
  global_storage
  source=$(scan)
  regular "$source" || die "expected one regular $layer config at $stem (.json, .yaml, .yml); found: ${source:-none}"
  case ${source##*.}:$format in json:json|yaml:yaml|yaml:yml|yml:yml|yml:yaml) die 'choose the other format' ;; esac
  destination=$stem.$format
  private_path "$destination"
  digest=$(hash "$source")
  source_inode=$(inode "$source")
  mode=$(repository_mode "$source")
  cp "$source" "$scratch/original"
  [ "$(hash "$scratch/original")" = "$digest" ] || die "$source changed during preview"
  prepare "$scratch/original"
  effective "$scratch/current" || die "$source is refused by ordinary resolution"
  same "$scratch/baseline" "$scratch/current" || die 'the active config changed during preview'
  candidate_hash=$(hash "$scratch/render")
  backup_base=$space/original.$(fingerprint "$source" "$digest" "$destination")
  sequence=1
  backup=$backup_base.$sequence
  while exists "$backup"; do
    sequence=$((sequence + 1))
    backup=$backup_base.$sequence
  done
  plan_token=$(fingerprint "$source" "$destination" "$digest" "$source_inode" "$mode" "$backup" "$(hash "$schema")" "$candidate_hash")
}

show_plan() {
  printf 'Layer: %s\nPublish: %s\nRetire: %s\nRetained original: %s/bytes\n' \
    "$layer" "$destination" "$source" "$backup"
  printf '%s\n' 'Formatting, whitespace and quoting will be rewritten.'
  if [ "${source##*.}" != json ]; then
    lines=$(sh "$resolver" --comment-lines --format "${source##*.}" "$scratch/original")
    if [ -n "$lines" ]; then
      printf '%s\n' "$lines" | while IFS= read -r line; do
        printf 'Discarded comment at line %s' "$line"
        if [ "$layer" = repo ]; then
          printf ' — '
          sed -n "${line}p" "$scratch/original"
        else printf '\n'; fi
      done
    fi
  fi
  if [ "$layer" = repo ]; then
    printf 'Repository file permissions: %s\n' "$mode"
    cat "$scratch/render"
  else printf 'Inspect the private source locally at %s.\n' "$source"; fi
  printf 'Confirm: %s\n' "$plan_token"
}

writer_start() {
  started=$(LC_ALL=C TZ=UTC0 ps -o lstart= -p "$1" 2>/dev/null) || return 1
  [ -n "$started" ] || return 1
  fingerprint "$started"
}

lock() {
  global_storage
  mkdir -p "$space"
  host=$(fingerprint "$(uname -n)")
  start=$(writer_start "$$") || start=unknown
  contender=$space/writer.$host.$$.$start
  mkdir "$contender" || die "$space already has a writer"
  guard=$contender
  # Publish our presence before looking for peers. Simultaneous contenders may
  # both stop, but they cannot both enter. Distinguish a reused PID by its start time.
  for peer in "$space"/writer.*; do
    [ "$peer" != "$guard" ] || continue
    [ -d "$peer" ] || continue
    case $peer in
      "$space/writer.$host."*)
        identity=${peer#"$space/writer.$host."}
        pid=${identity%%.*}
        case $pid in ''|0|*[!0-9]*) die "invalid writer record at $peer" ;; esac
        if kill -0 "$pid" 2>/dev/null; then
          recorded=${identity#*.}
          if [ "$recorded" = "$identity" ] || [ "$recorded" = unknown ] ||
            ! actual=$(writer_start "$pid") || [ "$recorded" = "$actual" ]; then
            die "$space has a live writer"
          fi
        fi
        rmdir "$peer" 2>/dev/null || [ ! -d "$peer" ] || die "could not clear stale writer $peer"
        ;;
      *) die "$space has a writer on another host" ;;
    esac
  done
}

read_pending() {
  record=$(cat "$pending")
  source=$(printf '%s\n' "$record" | jq -er .source)
  destination=$(printf '%s\n' "$record" | jq -er .destination)
  digest=$(printf '%s\n' "$record" | jq -er .originalHash)
  source_inode=$(printf '%s\n' "$record" | jq -er .sourceInode)
  mode=$(printf '%s\n' "$record" | jq -r '.repositoryMode // ""')
  case $mode in ''|[0-7][0-7][0-7]) ;; *) die "invalid record at $pending" ;; esac
  converted=$(printf '%s\n' "$record" | jq -er .candidateHash)
  backup=$(printf '%s\n' "$record" | jq -er .backup)
  case $source in "$stem.json"|"$stem.yaml"|"$stem.yml") ;; *) die "invalid record at $pending" ;; esac
  case $destination in "$stem.json"|"$stem.yaml"|"$stem.yml") ;; *) die "invalid record at $pending" ;; esac
  case $backup in "$space"/original.*) ;; *) die "invalid record at $pending" ;; esac
  [ "$source" != "$destination" ] || die "invalid record at $pending"
  format=${destination##*.}
  stage=$backup/stage
  candidate=$stage/candidate
  restored=$stage/restored
}

recovery_error() {
  printf 'convert-config: %s\nSource: %s\nDestination: %s\nPresent:\n%s\nRetained original: %s/bytes\nPending record: %s\n' \
    "$1" "$source" "$destination" "$(scan)" "$backup" "$pending" >&2
  if [ -d "$stage" ]; then printf 'Staged files: %s\n' "$stage" >&2; fi
  for saved in "$stage"/retired.*/"$name".*; do
    if exists "$saved"; then printf 'Retained file: %s\n' "$saved" >&2; fi
  done
  printf '%s\n' \
    'Stop conversion writers before manual recovery. Preserve intervening files in protected storage.' \
    'Keep one chosen config active. To use a retained copy, preserve the current files before putting the copy back.' \
    'Then verify ordinary resolution.' \
    "Then archive the pending record under an unused name in $backup before retrying." >&2
  exit 1
}

check_owned() {
  regular "$2" || recovery_error "unexpected path $2"
  case $1 in
    "$source")
      cmp -s "$2" "$backup/bytes" || recovery_error "intervening edit at $2"
      if [ "$(inode "$2")" != "$source_inode" ] &&
        ! [ "$2" -ef "$restored" ] && ! settled "$1" "$2"; then
        recovery_error "intervening replacement at $2"
      fi ;;
    "$destination")
      [ "$(hash "$2")" = "$converted" ] || recovery_error "intervening edit at $2"
      if ! [ "$2" -ef "$candidate" ] && ! settled "$1" "$2"; then
        recovery_error "cannot prove ownership of $2"
      fi ;;
    *) recovery_error "competing file $2" ;;
  esac
  if [ -n "$mode" ] && [ "$(repository_mode "$2")" != "$mode" ]; then
    recovery_error "intervening permission change at $2"
  fi
}

inspect() {
  for saved in "$stage"/retired.*/"$name".*; do
    if exists "$saved"; then check_owned "$directory/${saved##*/}" "$saved"; fi
  done
  state=
  for path in "$stem.json" "$stem.yaml" "$stem.yml"; do
    exists "$path" || continue
    check_owned "$path" "$path"
    if [ "$path" = "$source" ]; then state=${state}s; else state=${state}d; fi
  done
  case $state in ds) state=sd ;; '') recovery_error "neither $source nor $destination is active" ;; esac
}

stage_bytes() {
  [ -d "$stage" ] || mkdir "$stage"
  [ ! -L "$stage" ] || die "unexpected staging directory $stage"
  if exists "$2"; then
    regular "$2" && cmp -s "$1" "$2" || recovery_error "intervening edit at $2"
    if [ -n "$mode" ] && [ "$(repository_mode "$2")" != "$mode" ]; then
      recovery_error "intervening permission change at $2"
    fi
    return
  fi
  # Only a complete, verified write can acquire a candidate name.
  writing=$(mktemp "$stage/preparing.XXXXXXXX")
  cp "$1" "$writing"
  cmp -s "$1" "$writing" || die "incomplete candidate at $writing"
  [ -z "$mode" ] || chmod "$mode" "$writing"
  link "$writing" "$2"
  rm "$writing"
}

settled() {
  [ -f "$backup/completed" ] && [ "$(cat "$backup/completed")" = "$(fingerprint "$1" "$(inode "$2")")" ]
}

retire() {
  # A writer lock cannot stop an editor. Check the inode that was actually moved.
  retired=$(mktemp -d "$stage/retired.XXXXXXXX") || return 1
  mv "$1" "$retired/${1##*/}" || return 1
  check_owned "$1" "$retired/${1##*/}"
}

finish() {
  effective "$scratch/active" && same "$scratch/active" "$scratch/baseline" ||
    return 1
  inspect
  [ "$(scan)" = "$1" ] || recovery_error "another config appeared beside $1"
  fingerprint "$1" "$(inode "$1")" >"$backup/finishing"
  mv -f "$backup/finishing" "$backup/completed"
  if [ -d "$stage" ]; then
    for retired in "$stage"/retired.*; do
      [ -d "$retired" ] || continue
      rm -f "$retired/${source##*/}" "$retired/${destination##*/}" &&
        rmdir "$retired" || recovery_error "could not clear $retired"
    done
    rm -f "$candidate" "$restored" "$stage"/preparing.*
    rmdir "$stage"
  fi
  rm "$pending"
  printf 'Active: %s\nOriginal: %s/bytes\nOriginal hash: %s\n' "$1" "$backup" "$digest"
}

restore() {
  if exists "$candidate"; then
    regular "$candidate" && [ "$(hash "$candidate")" = "$converted" ] ||
      recovery_error "intervening edit at $candidate"
  fi
  inspect
  if [ "$state" = d ]; then
    private_path "$source"
    stage_bytes "$backup/bytes" "$restored"
    link "$restored" "$source" || recovery_error "cannot restore $source without replacing a file"
  fi
  inspect
  if [ "$state" = sd ]; then retire "$destination" || recovery_error "could not retire $destination"; fi
  finish "$source" || recovery_error "restored $source, but ordinary resolution failed"
}

complete() {
  inspect
  private_path "$destination"
  if [ "$state" = s ]; then
    stage_bytes "$scratch/render" "$candidate"
    inspect
    [ "$state" = s ] || recovery_error 'destination changed since validation'
    # link(1) publishes on the same filesystem in one no-replace operation.
    if ! link "$candidate" "$destination"; then
      if [ "$(scan)" = "$source" ]; then
        restore >&2
        die "could not publish $destination; kept $source"
      fi
      recovery_error "cannot publish $destination without replacing a file"
    fi
  fi
  inspect
  private_path "$destination"
  if [ "$state" = sd ] && ! retire "$source"; then
    restore >&2
    die "could not retire $source"
  fi
  if ! finish "$destination"; then
    restore >&2
    die 'active destination failed verification; restored the original'
  fi
}

if [ "$action" != status ]; then
  [ -f "$schema" ] || die 'the shared config schema is required'
  schema=$(CDPATH= cd -- "$(dirname "$schema")" && pwd -P)/${schema##*/}
fi
case $action in
  plan|apply)
    ! exists "$pending" || die "interrupted conversion at $pending; run status for recovery"
    plan
    if [ "$action" = plan ]; then show_plan; exit; fi
    [ "$consent" = "$plan_token" ] || die 'preview changed; obtain fresh confirmation'
    lock
    ! exists "$pending" || die "interrupted conversion at $pending; run status for recovery"
    [ "$(scan)" = "$source" ] && [ "$(inode "$source")" = "$source_inode" ] &&
      [ "$(repository_mode "$source")" = "$mode" ] && cmp -s "$source" "$scratch/original" || die "changed paths or bytes since preview at $stem"
    mkdir "$backup" || die "the recovery location changed; obtain fresh confirmation"
    cp "$scratch/original" "$backup/bytes"
    jq -n --arg source "$source" --arg destination "$destination" --arg backup "$backup" \
      --arg originalHash "$digest" --arg sourceInode "$source_inode" \
      --arg repositoryMode "$mode" --arg candidateHash "$candidate_hash" \
      '$ARGS.named' >"$backup/record"
    link "$backup/record" "$pending"
    read_pending
    complete
    ;;
  status|complete|restore)
    if ! exists "$pending"; then
      if [ "$action" = status ]; then
        printf 'Paths for %s:\n%s\nNo recorded conversion at %s\n' "$layer" "$(scan)" "$pending"
        for receipt in "$space"/original.*; do
          if [ -d "$receipt" ] && [ ! -f "$receipt/completed" ]; then
            printf 'Retained preparation: %s\n' "$receipt"
          fi
        done
        exit
      fi
      die "no recorded conversion at $pending"
    fi
    if [ "$action" != status ]; then lock; fi
    read_pending
    regular "$backup/bytes" && [ "$(hash "$backup/bytes")" = "$digest" ] ||
      recovery_error "missing or changed original at $backup/bytes"
    inspect
    staged=$(
      for path in "$candidate" "$restored" "$stage"/preparing.* "$stage"/retired.*/"$name".*; do
        if exists "$path"; then
          regular "$path" || recovery_error "unexpected recovery file $path"
          printf '%s %s\n' "$path" "$(hash "$path")"
        fi
      done
    )
    recovery_token=$(fingerprint "$(hash "$pending")" "$state" "$staged")
    if [ "$action" = status ]; then
      printf 'Recover %s: %s ↔ %s\nRetained original: %s/bytes\n' "$layer" "$source" "$destination" "$backup"
      printf 'Present: %s\nComplete or restore after confirmation.\nConfirm: %s\n' "$(scan)" "$recovery_token"
      if [ -d "$stage" ]; then printf 'Staged files: %s\n' "$stage"; fi
      exit
    fi
    [ "$consent" = "$recovery_token" ] || die 'recovery state changed; obtain fresh confirmation'
    prepare "$backup/bytes"
    [ "$(hash "$scratch/render")" = "$converted" ] || die 'the retained conversion no longer renders identically'
    "$action"
    ;;
esac
