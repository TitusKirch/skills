#!/bin/sh
# skill-capability: verify-run 1
# Runs a check command against a source snapshot inside an OS-enforced boundary, and says
# what it ran on.
#
#   verify-run.sh [options] -- <command> [argument…]
#
# The boundary is a bubblewrap namespace: no network, the system's programs read-only, the
# source read-only, and one scratch directory — a copy of the source, a home, a temp
# directory — as the only place anything can be written. The environment is built up, not
# inherited. Nothing of the caller is in it: no home, no credentials, no agent socket, no Git
# directory of the checkout it was started in.
#
# Source — exactly one:
#   --commit <rev>     that commit of the repository this is started in (default: HEAD)
#   --tree             the working tree as it stands: tracked files with their uncommitted
#                      changes, and untracked files that are not ignored — in a submodule or
#                      another repository inside it, as that repository's own Git lists them
#
# Inputs:
#   --tool <dir>       a toolchain to expose read-only and put on PATH (<dir>/bin where it
#                      exists) — the node installation the session uses, for one. Repeatable.
#   --expect <t>=<v>   the version the gate needs: `<t> --version` inside the runner has to
#                      start with <v> (`node=v24.`, `rustc=rustc 1.100.1`), and a number <v>
#                      ends in has to end there too: `Python 3.10.1` is not 3.10.12. Repeatable.
#                      A runner that resolves another version has not run the gate — it stops
#                      before it.
#   --input <dir>      any other read-only input at its own path — a package store for an
#                      offline install inside the runner. Repeatable.
#   --deps <path>      a dependency directory of the working tree (`node_modules`) to expose
#                      read-only at the same place in the snapshot. Repeatable; needs --lock.
#   --lock <file>      the lockfile those dependencies were installed from. The snapshot's
#                      copy has to be the working tree's, byte for byte. That the installation
#                      is up to date with it is the caller's part: nothing here can tell.
#   --ref <ref>        a ref of this repository the checks read (`origin/main`). Repeatable.
#                      With one, the snapshot is a Git repository of its own: HEAD is the
#                      source, each ref is there under its full name with its whole history,
#                      as last fetched, and nothing else of the checkout's repository is.
#                      Without one, the snapshot holds no Git metadata.
#
# Limits, all finite, all recorded:
#   --timeout <s>      wall clock            (default 900)
#   --cpu <s>          CPU time              (default 1800)
#   --memory <MB>      address space         (default 32768 — a runtime reserves far more
#                      than it uses; this bounds the reservation, not the resident set)
#   --procs <n>        processes and threads (default 4096)
#   --filesize <MB>    one file              (default 1024)
#   Scratch is a tmpfs: what the run writes is bounded by the kernel's limit for one.
#
#   --record <file>    write the record there instead of as the last line of stdout
#   --log <file>       capture gate stdout and stderr in a new private file. Report its
#                      completeness and failure diagnostics on stderr. Uses --filesize.
#
# The record is one line of JSON: the boundary, the source identity (the commit, or the head
# and a hash of the tree's content, executable bits included), the carried refs with the commit
# each one named, what each expected tool resolved to, the limits, the command, its exit status
# and the verdict.
#
# Exit status — taken from the command BEFORE anything is cleaned up:
#   0  green        the command ran in the boundary and exited 0
#   1  red          the command ran in the boundary and failed
#   3  unavailable  the gate did not run as required: no boundary can be made here, an input
#                   or the command itself is missing, an input does not match, the toolchain is
#                   another one, a limit was hit. That is unknown — not green, and not proof
#                   the change is defective.
#   2  usage
set -u

say() { printf 'verify-run: %s\n' "$*" >&2; }
usage() { say "$*"; say 'usage: verify-run.sh [--commit <rev> | --tree] [--tool <dir>]… [--expect <tool>=<version>]… [--input <dir>]… [--deps <path> --lock <file>]… [--ref <ref>]… [limits] [--record <file>] [--log <file>] -- <command> [argument…]'; exit 2; }

source_kind=commit
rev=HEAD
tools=
inputs=
expects=
deps=
lock=
refs=
timeout_s=900
cpu_s=1800
memory_mb=32768
procs=4096
filesize_mb=1024
record_to=
log_to=
nl='
'

while [ $# -gt 0 ]; do
  case "$1" in
    --commit) [ $# -ge 2 ] || usage '--commit needs a revision'; source_kind=commit; rev=$2; shift 2 ;;
    --tree) source_kind=tree; shift ;;
    --tool) [ $# -ge 2 ] || usage '--tool needs a directory'; tools="$tools$2$nl"; shift 2 ;;
    --input) [ $# -ge 2 ] || usage '--input needs a directory'; inputs="$inputs$2$nl"; shift 2 ;;
    --expect) [ $# -ge 2 ] || usage '--expect needs <tool>=<version>'; case "$2" in ?*=?*) ;; *) usage "--expect $2: not <tool>=<version>" ;; esac; expects="$expects$2$nl"; shift 2 ;;
    --deps) [ $# -ge 2 ] || usage '--deps needs a path'; deps="$deps$2$nl"; shift 2 ;;
    --lock) [ $# -ge 2 ] || usage '--lock needs a file'; lock=$2; shift 2 ;;
    --ref) [ -n "${2-}" ] || usage '--ref needs a ref'; refs="$refs$2$nl"; shift 2 ;;
    --timeout | --cpu | --memory | --procs | --filesize)
      [ $# -ge 2 ] || usage "$1 needs a number"
      case "$2" in '' | *[!0-9]*) usage "$1 $2: not a number" ;; esac
      case "$1" in
        --timeout) timeout_s=$2 ;; --cpu) cpu_s=$2 ;; --memory) memory_mb=$2 ;;
        --procs) procs=$2 ;; --filesize) filesize_mb=$2 ;;
      esac
      shift 2
      ;;
    --record) [ $# -ge 2 ] || usage '--record needs a file'; record_to=$2; shift 2 ;;
    --log) [ -n "${2-}" ] || usage '--log needs a new file'; log_to=$2; shift 2 ;;
    --) shift; break ;;
    *) usage "unknown option: $1" ;;
  esac
done
[ $# -gt 0 ] || usage 'no command after --'
[ -z "$deps" ] || [ -n "$lock" ] || usage '--deps needs --lock: dependencies count only for the lockfile they were installed from'

# --- the record ------------------------------------------------------------------------------

json() { printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g' | tr '\n\t' '  '; }
command_line=$*
program=$1
identity=
carried=
toolchain=
boundary=
log_state=missing

diagnostics() {
  LC_ALL=C VERIFY_RUN_COMMAND="$command_line" awk '
    BEGIN {
      check = ENVIRON["VERIFY_RUN_COMMAND"]
      gsub(/[[:cntrl:]]/, " ", check)
    }
    function diagnostic(at, detail, row) {
      row = sprintf("  %d: %s%s%s", at, (check ? "[" check "] " : ""),
                    substr(detail, 1, 320),
                    (length(detail) > 320 ? sprintf(" … (%d bytes omitted)", length(detail) - 320) : ""))
      if (++matches <= 4) print row
      else last[matches % 2] = row
    }
    function finish_test() {
      if (test_detail) diagnostic(test_line, test_location " — " test_name test_detail)
      test_name = test_location = test_detail = ""
      test_details = 0
    }
    function finish_rust() {
      diagnostic(rust_line, rust)
      rust = ""
    }
    {
      gsub(/\033\[[0-?]*[ -\/]*[@-~]/, "")
      gsub(/[[:cntrl:]]/, " ")
      if (rust) {
        if (!rust_panic && /^ +--> /) {
          rust = rust " — " substr($0, index($0, "-->") + 4)
          finish_rust()
          next
        }
        if (rust_panic && (NR == rust_line + 1 && /^[^[:space:]]/ && !/^note: / ||
                           NR <= rust_line + 3 && /^ +(left|right): /)) {
          sub(/^ +/, "")
          rust = rust " — " $0
          next
        }
        finish_rust()
      }
      if (lint) {
        location = ($0 ~ /^[[:space:]]+╭─\[/)
        diagnostic(NR - 1, lint (location ? " " substr($0, index($0, "[")) : ""))
        lint = ""
        if (location) next
      }
      if (/^[>$] /) {
        finish_test()
        test_summary = 0
        check = substr($0, 3)
        next
      }
      # Node repeats failures in its final summary with names, locations and assertion details.
      if (/^✖ failing tests:$/) { test_summary = 1; next }
      if (test_summary && /^test at /) {
        finish_test()
        test_line = NR
        test_location = substr($0, 9)
        next
      }
      if (test_location && /^✖ /) { test_name = $0; next }
      if (test_name && /^  \047test failed\047$/) next
      if (test_name && /^  [^ ]/ && test_details < 2) {
        test_detail = test_detail " — " substr($0, 3)
        test_details++
        next
      }
      if (/^error: (could not compile `|test failed(, to rerun pass |$))/) next
      if (/^error\[E[0-9]+\]:/ || /^thread .+ panicked at /) {
        rust = $0
        rust_line = NR
        rust_panic = /^thread /
        next
      }
      if (/^[[:space:]]+(×|⚠) /) { lint = $0; sub(/^ +/, "", lint); next }
      if (check ~ /^oxfmt([[:space:]]|$)/ && / \([0-9]+ms\)$/) { diagnostic(NR, $0); next }
      text = tolower($0)
      if (/^ *(✔|﹣|ℹ|✖) / || text ~ /^ *ok [0-9]/ ||
          (text ~ /^ *not ok / && text ~ /# *(skip|todo)( |$)/)) next
      if (text ~ /^(format issues found in above |skills registry out of sync:|[a-z_]*error(:| \[err_[a-z0-9_]+\]:)|fatal:|panic:|err_[a-z_]+|\[err_[a-z_]+)/ ||
          text ~ /^[^[:space:]].*: error [a-z]+[0-9]+:/ || text ~ /^ *not ok /) diagnostic(NR, $0)
    }
    END {
      if (rust) finish_rust()
      if (lint) diagnostic(NR, lint)
      finish_test()
      if (!matches) printf "  Diagnosis inconclusive%s%s. Inspect the captured log.\n",
                           (check ? " after " : ""), check
      if (matches > 6) printf "  %d other diagnostics omitted\n", matches - 6
      for (i = (matches > 6 ? matches - 1 : 5); i <= matches; i++) print last[i % 2]
    }' < "$log_to" >&2
}

report_log() {
  [ -n "$log_to" ] || return 0
  if [ "$log_state" = missing ]; then
    say "log missing — no capture created at $log_to"
    return
  fi
  if [ "$log_state" = truncated ]; then
    say "log truncated — capture failed or hit its file limit; omitted bytes unknown — $log_to"
  else
    bytes=$(wc -c < "$log_to") || bytes=unknown
    say "log complete ($bytes bytes) — $log_to"
  fi
  if [ "$1" != green ]; then
    diagnostics || say "diagnostics unreadable — inspect the captured log at $log_to"
  fi
}

finish() { # finish <exit status of this script> <verdict> <reason> <exit status of the command | null>
  line=$(printf '{"runner":"verify-run.sh","verdict":"%s","reason":"%s","boundary":"%s","source":{%s},"refs":[%s],"toolchain":[%s],"limits":{"wall_s":%s,"cpu_s":%s,"memory_mb":%s,"procs":%s,"filesize_mb":%s},"command":"%s","exit":%s}' \
    "$2" "$(json "$3")" "$(json "$boundary")" "$identity" "$carried" "$toolchain" \
    "$timeout_s" "$cpu_s" "$memory_mb" "$procs" "$filesize_mb" "$(json "$command_line")" "$4")
  report_log "$2"
  # On a line of its own, whatever the command left the cursor on.
  if [ -n "$record_to" ]; then printf '%s\n' "$line" > "$record_to"; else printf '\n%s\n' "$line"; fi
  [ -z "${hold-}" ] || rm -rf "$hold"
  exit "$1"
}
unavailable() { say "unavailable — $1"; finish 3 unavailable "$1" null; }

# --- the boundary: can one be made here at all? ---------------------------------------------

for need in git tar sha256sum; do
  command -v "$need" > /dev/null 2>&1 || unavailable "$need is not installed"
done
command -v bwrap > /dev/null 2>&1 || unavailable 'no OS-enforced runner: bubblewrap (bwrap) is not installed'
command -v prlimit > /dev/null 2>&1 || unavailable 'no way to set resource limits: prlimit is not installed'
command -v timeout > /dev/null 2>&1 || unavailable 'no way to bound the wall clock: timeout is not installed'
bwrap --unshare-all --ro-bind / / true < /dev/null > /dev/null 2>&1 ||
  unavailable 'no OS-enforced runner: bubblewrap cannot create a namespace here'
boundary="$(bwrap --version 2> /dev/null): no network, system and source read-only, scratch on a tmpfs, empty environment"

# No protocol is allowed to any Git call from here on: in a partial clone, reading an object it
# lacks would fetch it, with the caller's access.
export GIT_ALLOW_PROTOCOL=none

top=$(git rev-parse --show-toplevel 2> /dev/null) || unavailable 'not inside a Git repository'
cd "$top" || unavailable "cannot enter $top"
if [ -n "$log_to" ] && [ -n "$record_to" ]; then
  [ "$(realpath -m -- "$log_to")" != "$(realpath -m -- "$record_to")" ] ||
    usage '--record and --log need distinct files'
fi

# --- the source: a snapshot nothing of this checkout's configuration has run on -------------

hold=$(mktemp -d "${TMPDIR:-/tmp}/verify-run.XXXXXX") || unavailable 'no temporary directory'
mkdir "$hold/src"

# A repository can name a filter for a path, and a checkout would run it. None of them runs
# here: every driver this checkout's configuration defines is switched off by name, and the
# caller's own and the system's configuration are not read at all. No hook fires on the
# plumbing used below, and none is configured for it either.
drivers=$(git config --get-regexp '^filter\..*\.(smudge|process|clean)$' 2> /dev/null | sed 's/^filter\.\(.*\)\.[a-z]* .*/\1/' | sort -u)
git_quiet() {
  (
    old_ifs=$IFS
    IFS=$nl
    for name in $drivers; do
      set -- -c "filter.$name.smudge=" -c "filter.$name.process=" -c "filter.$name.clean=" -c "filter.$name.required=false" "$@"
    done
    IFS=$old_ifs
    GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 exec git -c core.hooksPath=/dev/null "$@"
  )
}

# The name as Git itself resolves it, and only where it is a ref: `HEAD~1`, a hash or a
# pattern names no ref that could be carried.
full_ref() {
  for name in "$1" "refs/$1" "refs/tags/$1" "refs/heads/$1" "refs/remotes/$1" "refs/remotes/$1/HEAD"; do
    case "$name" in refs/*) ;; *) continue ;; esac
    if git show-ref --verify -q -- "$name" 2> /dev/null; then printf '%s\n' "$name"; return 0; fi
  done
  return 1
}

resolve_refs() {
  : > "$hold/refs"
  while IFS= read -r ref; do
    [ -n "$ref" ] || continue
    full=$(full_ref "$ref") || unavailable "no such ref: $ref"
    # An annotated tag is carried as the object it is; the record names the commit behind it.
    object=$(git rev-parse --verify -q "$full" 2> /dev/null) || unavailable "no such ref: $ref"
    at=$(git rev-parse --verify -q "$object^{commit}" 2> /dev/null) || unavailable "the ref $ref does not name a commit"
    printf '%s %s\n' "$object" "$full" >> "$hold/refs"
    carried="$carried${carried:+,}$(printf '{"ref":"%s","commit":"%s"}' "$(json "$full")" "$at")"
  done << REFS
$refs
REFS
}

# Git's own error names an object. What the caller can fetch is a ref, so each history is walked
# by itself to find the ones that lack something. The empty shallow file makes Git walk past the
# cut of a shallow clone instead of ending there as if the history were whole.
lacking() { # lacking < lines of "<object> <name>"
  names=$(while read -r at name; do
    GIT_SHALLOW_FILE='' git_quiet rev-list --objects "$at" > /dev/null 2>&1 || printf '%s, ' "$name"
  done)
  [ -z "$names" ] || printf ' (incomplete in this checkout: %s)' "${names%, }"
}

no_source() {
  resolve_refs
  unavailable "$1$(lacking < "$hold/refs")"
}

# What a repository inside the working tree holds, by its own Git. It is named outright, so a broken
# one is an error and not the repository around it, and its file system monitor is not started.
nested_files() ( # nested_files <directory>
  # shellcheck disable=SC2046
  unset $(git rev-parse --local-env-vars)
  cd "./$1" && LC_ALL=C git -c core.fsmonitor= --git-dir=.git --work-tree=. ls-files -z --cached --others --exclude-standard
)

# Of the names that gave, the files that are there. A name below a link was replaced by the link, and
# one in a directory that cannot be entered only looks deleted.
cat > "$hold/select.sh" << 'SELECT'
hold=$1 repo=$2 checked= linked=
shift 2
submodule() (
  unset $(git rev-parse --local-env-vars)
  cd "$repo" && git --literal-pathspecs -c core.fsmonitor= --git-dir=.git --work-tree=. ls-files --stage -- "$1" | grep -q '^160000 '
)
for file do
  file=$repo/${file%/}
  dir=${file%/*}
  if [ "$dir" != "$checked" ]; then
    checked=$dir linked=
    while [ "$dir" != "$repo" ]; do [ ! -L "$dir" ] || linked=1; dir=${dir%/*}; done
  fi
  [ -z "$linked" ] || continue
  if [ -L "$file" ] || [ -f "$file" ]; then
    printf '%s\0' "$file"
  elif [ -d "$file" ]; then
    mkdir -p "$hold/src/$file" || exit 1
    if [ -e "$file/.git" ] || [ -L "$file/.git" ]; then
      printf '%s\n' "${file#./}" >> "$hold/repos"
    elif [ -n "$(ls -A "$file")" ] && submodule "${file#"$repo"/}"; then # Git lists nothing below it
      echo "$file is no repository and not empty" >&2
      exit 1
    fi
  else
    dir=$file
    until [ -d "$dir" ]; do dir=${dir%/*}; done
    [ -x "$dir" ] || { echo "no access to $dir" >&2; exit 1; }
  fi
done
SELECT
# GNU tar reads a backslash in a name as an escape unless told not to; another one has no such option.
cat > "$hold/copy.sh" << 'COPY'
hold=$1
shift
[ $# -gt 0 ] || exit 0
raw=--no-unquote
tar "$raw" -cf /dev/null -T /dev/null 2> /dev/null || raw=
{ tar $raw -cf - "$@" || : > "$hold/partial"; } | tar -xf - -C "$hold/src" && [ ! -e "$hold/partial" ]
COPY

head=$(git rev-parse --verify -q HEAD 2> /dev/null) || head=
if [ "$source_kind" = commit ]; then
  sha=$(git rev-parse --verify -q "$rev^{commit}" 2> /dev/null) || no_source "no such commit: $rev"
  GIT_INDEX_FILE="$hold/index" git_quiet read-tree "$sha" 2> "$hold/err" || no_source "cannot read the tree of $sha"
  GIT_INDEX_FILE="$hold/index" git_quiet checkout-index -a --prefix="$hold/src/" 2> "$hold/err" ||
    no_source "cannot write the snapshot of $sha: $(head -n 1 "$hold/err")"
  identity=$(printf '"kind":"commit","commit":"%s"' "$sha")
  tip=$sha
else
  # Unquoted as far as Git can: by default it also quotes every name that is not ASCII.
  git -c core.quotePath=false ls-files --cached --others --exclude-standard > "$hold/files" 2> "$hold/err" || unavailable 'cannot list the working tree'
  if grep -q "$(printf '[\t"\\\\]')" "$hold/files"; then
    unavailable 'a file name holds a tab, a quote or a backslash: the working tree cannot be snapshotted by name'
  fi
  # What is listed and still there — a tracked file deleted in the tree is part of the change. One
  # that a sparse checkout leaves out, or in a directory this account may not enter, only looks
  # deleted.
  git -c core.quotePath=false ls-files -t 2> "$hold/err" > "$hold/tagged" || unavailable 'cannot list the working tree'
  : > "$hold/present"
  : > "$hold/plain"
  : > "$hold/repos"
  while IFS= read -r file; do
    if [ -e "$file" ] || [ -L "$file" ]; then
      # A directory in the place of a tracked file: what it holds is listed by itself.
      [ ! -d "$file" ] || [ -L "$file" ] || [ -e "$file/.git" ] || [ -L "$file/.git" ] ||
        git --literal-pathspecs ls-files --stage -- "$file" | grep -q '^160000 ' || continue
      printf '%s\n' "$file" >> "$hold/present"
      if [ ! -L "$file" ] && { [ -e "$file/.git" ] || [ -L "$file/.git" ]; }; then
        printf '%s\n' "${file%/}" >> "$hold/repos"
      else
        printf '%s\n' "$file" >> "$hold/plain"
      fi
      continue
    fi
    ! grep -qxF -e "S $file" "$hold/tagged" || unavailable "cannot copy the working tree: the sparse checkout leaves out $file"
    dir=$file
    while case "$dir" in */*) dir=${dir%/*} ;; *) dir=. ;; esac; [ ! -d "$dir" ]; do :; done
    [ -x "$dir" ] || unavailable "cannot copy the working tree: no access to $dir"
  done < "$hold/files"
  if [ -s "$hold/plain" ]; then
    # Both ends count: an archive that lacks a file it could not read still unpacks cleanly.
    { tar -cf - -T "$hold/plain" 2> "$hold/err" || : > "$hold/partial"; } |
      tar -xf - -C "$hold/src" 2>> "$hold/err" && [ ! -e "$hold/partial" ] ||
      unavailable "cannot copy the working tree: $(head -n 1 "$hold/err")"
  fi
  # A repository found inside another one joins the list this loop reads. Any file name is taken.
  while IFS= read -r repo; do
    nested_files "$repo" > "$hold/listed" 2> "$hold/err" ||
      unavailable "cannot list the files of the nested repository $repo: $(head -n 1 "$hold/err")"
    # Git only warns about a directory it cannot open.
    ! grep 'could not open directory' "$hold/err" > "$hold/unread" ||
      unavailable "cannot list the files of the nested repository $repo: $(head -n 1 "$hold/unread")"
    mkdir -p "$hold/src/$repo" 2> "$hold/err" &&
      xargs -0 sh "$hold/select.sh" "$hold" "./$repo" < "$hold/listed" > "$hold/selected" 2> "$hold/err" &&
      xargs -0 sh "$hold/copy.sh" "$hold" < "$hold/selected" 2> "$hold/err" ||
      unavailable "cannot copy the nested repository $repo: $(head -n 1 "$hold/err")"
  done < "$hold/repos"
  # The identity is the snapshot's: the bytes of each file, where each link points, and which
  # files are executable. A directory is a nested repository.
  : > "$hold/entries"
  while IFS= read -r file; do
    if [ -L "$hold/src/$file" ]; then
      entry="link:$(readlink "$hold/src/$file")"
    elif [ -d "$hold/src/$file" ]; then
      entry=directory
    else
      entry=$(git hash-object --no-filters -- "$hold/src/$file" 2> /dev/null) || unavailable "cannot read $file in the snapshot"
    fi
    printf '%s %s\n' "$entry" "$file" >> "$hold/entries"
  done < "$hold/present"
  (cd "$hold/src" && find . -type f -perm -100 | LC_ALL=C sort) >> "$hold/entries"
  content=$(sha256sum < "$hold/entries" | cut -d' ' -f1)
  identity=$(printf '"kind":"tree","head":"%s","content":"sha256:%s"' "$head" "$content")
  tip=$head
fi

# --- the history: a repository of the snapshot's own, with the named refs and nothing else ----

# Git on the snapshot's repository alone. A caller started by a hook has the checkout's
# repository in its environment, and that would win over the directory.
git_carried() {
  (
    # shellcheck disable=SC2046
    unset $(git rev-parse --local-env-vars)
    GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 exec git -C "$hold/src" -c core.logAllRefUpdates=false "$@"
  )
}

if [ -n "$refs" ]; then
  [ -n "$tip" ] || unavailable 'the checkout has no commit yet: there is no HEAD to carry'
  resolve_refs

  no_history() { unavailable "cannot carry the Git history: $1$(sed -n '1s/^/: /p' "$hold/err")"; }
  incomplete() { no_history "$1$({ printf '%s the source commit\n' "$tip"; cat "$hold/refs"; } | lacking)"; }
  : > "$hold/err"
  # A submodule's `.git` in the working tree points back into the checkout's repository. Found
  # without following a link, so nothing outside the snapshot is ever removed.
  find -P "$hold/src" -mindepth 2 -name .git -prune -exec rm -rf {} + 2> "$hold/err" || no_history 'a nested repository could not be left out'
  git_carried init -q --template= --object-format="$(git rev-parse --show-object-format)" 2> "$hold/err" || no_history 'no repository could be made'
  { printf '%s\n' "$tip"; cut -d' ' -f1 "$hold/refs"; } |
    git_quiet pack-objects -q --revs --stdout 2> "$hold/err" |
    git_carried index-pack --stdin > /dev/null 2>&1 || incomplete 'its objects could not be copied'
  while read -r at full; do
    git_carried update-ref "$full" "$at" 2> "$hold/err" || no_history "$full could not be written"
  done < "$hold/refs"
  git_carried update-ref --no-deref HEAD "$tip" 2> "$hold/err" || no_history 'HEAD could not be written'
  git_carried rev-list --quiet HEAD --all 2> "$hold/err" || incomplete 'commits are missing'
  if [ "$source_kind" = commit ]; then
    git_carried read-tree HEAD 2> "$hold/err"
  else
    # A directory in the list is a submodule, which the index holds as the commit it is at, or a
    # repository the checkout does not track, whose files the snapshot took as files.
    : > "$hold/nested"
    while IFS= read -r file; do
      if [ ! -d "$file" ] || [ -L "$file" ]; then
        printf '%s\n' "$file"
      elif ! git --literal-pathspecs ls-files --stage -- "$file" | grep '^160000 ' >> "$hold/submodules"; then
        (cd "$hold/src" && find -P "./$file" \( -type f -o -type l \) -print0) >> "$hold/nested"
      fi
    done < "$hold/present" > "$hold/indexed"
    git_carried update-index --add --stdin < "$hold/indexed" 2> "$hold/err" &&
      git_carried update-index --add -z --stdin < "$hold/nested" 2> "$hold/err" &&
      { [ ! -s "$hold/submodules" ] || git_carried update-index --index-info < "$hold/submodules" 2> "$hold/err"; }
  fi || no_history 'the index could not be written'
fi

# --- dependencies: only the ones that belong to this source's lockfile -----------------------

binds=
old_ifs=$IFS
IFS=$nl
if [ -n "$deps" ]; then
  [ -f "$lock" ] || { IFS=$old_ifs; unavailable "missing dependency input: the lockfile $lock is not in the working tree"; }
  [ -f "$hold/src/$lock" ] || { IFS=$old_ifs; unavailable "the source has no $lock: its dependencies cannot be the working tree's"; }
  cmp -s "$lock" "$hold/src/$lock" ||
    { IFS=$old_ifs; unavailable "the dependency inputs do not match the selected lockfile: $lock differs between the source and the working tree"; }
  for dep in $deps; do
    [ -d "$top/$dep" ] || { IFS=$old_ifs; unavailable "missing dependency input: $dep is not installed in the working tree"; }
    binds="$binds$dep$nl"
  done
fi
for tool in $tools; do
  [ -d "$tool" ] || { IFS=$old_ifs; unavailable "missing toolchain input: $tool is not a directory"; }
done
for input in $inputs; do
  [ -d "$input" ] || { IFS=$old_ifs; unavailable "missing input: $input is not a directory"; }
done
IFS=$old_ifs

# --- what runs inside: copy the source into scratch, prove the toolchain, run the command ---
#
# It reports over two descriptors — scratch is gone with the namespace — and closes both
# before the command starts, so nothing the command runs can write a toolchain or a "ready"
# of its own.
cat > "$hold/inside.sh" << 'INSIDE'
set -u
mkdir -p /work/src /work/home /work/tmp
cp -a /source/. /work/src/ 2> /work/tmp/copy.err || { head -n 1 /work/tmp/copy.err >&2; exit 96; }
cd /work/src || exit 96
# The copy has other timestamps than the index recorded: without this, every file of a carried
# repository reads as modified to a check that compares them (`git diff-files`).
[ ! -d .git ] || git update-index -q --refresh > /dev/null 2>&1 3>&- 4>&-
while IFS= read -r pair; do
  tool=${pair%%=*}
  want=${pair#*=}
  got=$("$tool" --version 2> /dev/null < /dev/null | head -n 1) || got=
  printf '%s\t%s\t%s\n' "$tool" "$want" "$got" >&3
  case "$got" in "$want"*) ;; *) exit 97 ;; esac
  case "$want" in *[0-9]) case "$got" in "$want"[0-9]*) exit 97 ;; esac ;; esac
done < /expects
# Looked up as exec does it: `command -v` would also answer for a builtin.
startable() (
  case "$1" in */*) [ -f "$1" ] && [ -x "$1" ]; exit ;; esac
  set -f
  IFS=:
  for dir in $PATH; do [ ! -f "$dir/$1" ] || [ ! -x "$dir/$1" ] || exit 0; done
  exit 1
)
startable "$1" || exit 98
echo ready >&4
exec "$@" 3>&- 4>&-
INSIDE
# One expectation per line: a version can hold a space (`rustc 1.100.1`).
printf '%s' "$expects" > "$hold/expects"

# --- the namespace ---------------------------------------------------------------------------

{
  printf '%s\n' --unshare-all --die-with-parent --new-session --proc /proc --dev /dev --tmpfs /tmp --tmpfs /work
  for dir in /usr /bin /sbin /lib /lib32 /lib64 /libx32 /etc /opt; do
    [ -e "$dir" ] || continue
    if [ -L "$dir" ]; then printf '%s\n' --symlink "$(readlink "$dir")" "$dir"; else printf '%s\n' --ro-bind "$dir" "$dir"; fi
  done
  path=
  old_ifs=$IFS
  IFS=$nl
  for tool in $tools; do
    printf '%s\n' --ro-bind "$tool" "$tool"
    if [ -d "$tool/bin" ]; then path="$path$tool/bin:"; else path="$path$tool:"; fi
  done
  for input in $inputs; do printf '%s\n' --ro-bind "$input" "$input"; done
  printf '%s\n' --ro-bind "$hold/src" /source --ro-bind "$hold/inside.sh" /inside.sh --ro-bind "$hold/expects" /expects
  for dep in $binds; do printf '%s\n' --ro-bind "$top/$dep" "/work/src/$dep"; done
  IFS=$old_ifs
  printf '%s\n' --chdir /work --clearenv \
    --setenv PATH "${path}/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin" \
    --setenv HOME /work/home --setenv TMPDIR /work/tmp --setenv LANG C.UTF-8 --setenv CI true
} > "$hold/args"

# One argument per line, in front of the command. Lines are split on newlines only, and no
# pattern in them is expanded.
old_ifs=$IFS
IFS=$nl
set -f
# shellcheck disable=SC2046
set -- $(cat "$hold/args") sh /inside.sh "$@"
set +f
IFS=$old_ifs

run_gate() {
  prlimit --cpu="$cpu_s" --as="$((memory_mb * 1024 * 1024))" --nproc="$procs" --fsize="$((filesize_mb * 1024 * 1024))" -- \
    timeout -k 5 "$timeout_s" bwrap "$@" 3> "$hold/toolchain" 4> "$hold/ready" < /dev/null
}

capture_log() (
  umask 077
  [ ! -e "$log_to" ] && [ ! -L "$log_to" ] || exit 1
  set -C
  exec 5> "$log_to"
  : > "$hold/log-open"
  exec prlimit --fsize="$((filesize_mb * 1024 * 1024))" -- cat >&5
)

if [ -z "$log_to" ]; then
  run_gate "$@"
  status=$?
else
  # Keep reading after a write failure so the collector cannot signal the gate with SIGPIPE.
  { run_gate "$@"; printf '%s\n' "$?" > "$hold/status"; } 2>&1 |
    { capture_log 2> /dev/null || { : > "$hold/log-partial"; cat > /dev/null; }; }
  if [ -e "$hold/log-open" ]; then
    log_state=complete
    [ ! -e "$hold/log-partial" ] || log_state=truncated
  fi
  IFS= read -r status < "$hold/status" || unavailable 'could not collect the command exit status'
fi

# --- what it ran on, and the verdict — the status is the command's, taken before cleanup -----

if [ -s "$hold/toolchain" ]; then
  toolchain=$(awk -F '\t' '{ gsub(/["\\]/, "", $3); printf "%s{\"tool\":\"%s\",\"expected\":\"%s\",\"resolved\":\"%s\"}", (NR > 1 ? "," : ""), $1, $2, $3 }' "$hold/toolchain")
fi

# Only a run that never got to the command ends with a status of the runner's own.
[ -s "$hold/ready" ] || case "$status" in
  98) unavailable "the runner cannot start the command: $program is missing there or not executable" ;;
  97)
    # The check stops at the first tool that does not match, so the last one is it.
    wrong=$(tail -n 1 "$hold/toolchain" | awk -F '\t' '{ printf "%s resolves to %s inside the runner, expected %s", $1, ($3 == "" ? "nothing" : $3), $2 }')
    unavailable "wrong toolchain: ${wrong:-an expected tool did not resolve}"
    ;;
  96) unavailable 'the runner could not copy the source into its scratch' ;;
  *) unavailable "the runner did not reach the command (status $status)" ;;
esac
case "$status" in
  124 | 137) unavailable "a limit was hit: the command did not finish within ${timeout_s}s of wall clock, or was killed" ;;
esac

if [ "$status" -eq 0 ]; then
  finish 0 green 'the command exited 0 inside the boundary' 0
fi

# A commit holds a submodule as a commit id alone, and a working tree may not have it checked out:
# the record says so, since a failure can come from those files alone.
[ "$source_kind" = tree ] || export GIT_INDEX_FILE="$hold/index"
empty=$(git -c core.quotePath=false ls-files --stage | grep '^160000 ' | cut -f2- | while IFS= read -r path; do
  [ ! -d "$hold/src/$path" ] || [ -n "$(ls -A "$hold/src/$path")" ] || printf '%s, ' "$path"
done)
why="the command exited $status inside the boundary${empty:+, without the files of a submodule: ${empty%, }}"
say "red — $why"
finish 1 red "$why" "$status"
