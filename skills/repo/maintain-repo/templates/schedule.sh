#!/bin/sh
# maintain-repo's run log and the model-free check that reads it, as one command per call.
#
#   schedule.sh check  [--base <branch>]     0 due · 10 nothing to act on · 11 unknown
#   schedule.sh status [--base <branch>]     the same verdict, with one line per scheduled step
#   schedule.sh steps                        the step catalogue the check uses: step, paths
#   schedule.sh record <step> <outcome> [--note <text>] [--commit <rev>] [--base <branch>]
#                                            0 recorded · 11 could not record
#
# Exit 2 is a call it cannot serve: a bad verb, an unknown step or outcome. Every other exit
# than 0 and 10 is unknown, a crash included — a caller starts an agent on 0 only, and never
# reads anything but 10 as "nothing to act on".
#
# `check`, `status` and `steps` are reads: they write no file, no ref and no lock, so a loop
# or a scheduler can run them as often as it likes. `record` is the log's one writer, and the
# pass calls it once a step has ended, or was skipped because it cannot run here.
#
# The log belongs to ONE clone: it lives in the git common dir, so every worktree of the clone
# shares it, and nothing of it is committed. A new clone has no history, so every scheduled
# step is due there on first use. One line per attempt, tab-separated:
#
#   1 <epoch> <base> <step> <outcome> <commits> <note>
#
# <commits> is the history the step saw: the tips of the local base and of origin/<base>, an
# ancestor dropped, as full object ids joined by commas — or the one --commit names. A change
# reachable from none of them is new to the step.
#
# <outcome> is changed · unchanged · failed · declined · held. changed and unchanged advance the
# step's baseline; held does not, but it is the point a held step's clock restarts from, so the
# same held work does not wake a worker again; failed and declined change nothing.
#
# Only HEAD sets the schedule. Working-tree changes have no effect until committed.
#
# The check reads the local clock, the log and git history — never the forge, never a registry.
# A scheduled step is due on first use, when its interval has elapsed since its reference run,
# or when a committed change to one of its relevant paths landed on the maintenance base after
# that run. Steps driven by outside events (alerts, bot requests, releases) have no paths and
# are due by interval only.

LC_ALL=C
export LC_ALL GIT_NO_LAZY_FETCH=1 GIT_NO_REPLACE_OBJECTS=1
set -f

here=$(dirname "$0")
tab=$(printf '\t')
nl='
'

usage() {
  echo "usage: schedule.sh check|status [--base <branch>] · steps · record <step> <outcome> [--note <text>] [--commit <rev>] [--base <branch>]" >&2
  exit 2
}

# The step catalogue: the pass's order, and the paths whose committed change makes a step due.
# Empty paths → driven by outside events, due by interval only. Pinned against the catalogue in
# REFERENCE.md by the repo's tests.
STEPS="triage-security merge-deps update-deps tituskirch-skills-setup sync-manifest-links write-agent-instructions write-contributing compact-readme write-docs"
MANIFESTS='**/package.json **/composer.json **/Cargo.toml **/pyproject.toml **/setup.cfg **/setup.py **/pubspec.yaml **/*.gemspec **/pom.xml **/build.gradle **/build.gradle.kts **/*.csproj **/*.fsproj **/*.vbproj **/*.nuspec **/Directory.Build.props **/DESCRIPTION **/mix.exs **/*.cabal **/package.yaml **/Chart.yaml **/meta/main.yml **/meta/main.yaml **/galaxy.yml **/galaxy.yaml **/extension.toml **/alire.toml **/*.rockspec **/vcpkg.json **/CMakeLists.txt **/conanfile.py **/PKGBUILD **/APKBUILD **/debian/control **/*.spec'
manifest_pathspecs() {
  for path in $MANIFESTS; do printf ':(top,glob)%s\n' "$path"; done
  for dir in node_modules vendor .gradle build target dist evals test/fixtures tests/fixtures __fixtures__; do
    printf ':(top,glob,exclude)**/%s/**\n' "$dir"
  done
}
manifest_present() (
  set -- $(manifest_pathspecs)
  empty=$(git hash-object -t tree /dev/null) || exit 2
  matches=$(git diff-tree --no-commit-id -r "$empty" HEAD -- "$@") || exit 2
  printf '%s\n' "$matches" | grep -q '^:000000 100'
)
CONFIG_PATHS=".tituskirch-skills.json .tituskirch-skills.yaml .tituskirch-skills.yml"
paths_of() {
  case $1 in
  triage-security | merge-deps | update-deps) echo "" ;;
  tituskirch-skills-setup) echo "$CONFIG_PATHS" ;;
  sync-manifest-links) echo "$CONFIG_PATHS $MANIFESTS" ;;
  write-agent-instructions) echo "AGENTS.md CLAUDE.md GEMINI.md .cursorrules .cursor/rules .github/copilot-instructions.md package.json" ;;
  write-contributing) echo "CONTRIBUTING.md $CONFIG_PATHS package.json commitlint.config.* .commitlintrc* .github/ISSUE_TEMPLATE" ;;
  compact-readme) echo "README.md" ;;
  write-docs) echo "docs" ;;
  *) return 1 ;;
  esac
}

# What `schedule: true` stands for: the interval of each step, and the files one of which HEAD has
# to hold for the step to have anything to reconcile. Without that a repo with no docs would have
# write-docs due for ever. Pinned against REFERENCE.md like the paths.
interval() { case $1 in merge-deps | update-deps) echo 7 ;; *) echo 30 ;; esac; }
signal_of() {
  case $1 in
  tituskirch-skills-setup) echo "$CONFIG_PATHS" ;;
  write-agent-instructions) echo "AGENTS.md CLAUDE.md GEMINI.md .cursorrules .cursor/rules .github/copilot-instructions.md" ;;
  write-contributing) echo "CONTRIBUTING.md" ;;
  compact-readme) echo "README.md" ;;
  write-docs) echo "docs" ;;
  esac
}
default_schedule() {
  for s in $STEPS; do
    if [ "$s" = sync-manifest-links ]; then
      manifest_present
      case $? in 0) ;; 1) continue ;; *) return 1 ;; esac
    fi
    signal=$(signal_of "$s") there=
    for p in $signal; do git cat-file -e "HEAD:$p" 2>/dev/null && there=1 && break; done
    [ -n "$signal" ] && [ -z "$there" ] || echo "$s"
  done
}

# Steps renamed after runs were logged, as old:new. A logged run under the old name still
# counts for the new one; the config and `record` take the new name only.
RENAMED_STEPS="tituskirch-skills-config:tituskirch-skills-setup configure-tituskirch-skills:tituskirch-skills-setup"

known_step() {
  for s in $STEPS; do [ "$s" = "$1" ] && return 0; done
  return 1
}

unknown() {
  echo "unknown: $*"
  exit 11
}

verb=$1
[ -n "$verb" ] || usage
shift

base= note= rev= step= outcome=
case $verb in
check | status) ;;
steps)
  for s in $STEPS; do printf '%s\t%s\n' "$s" "$(paths_of "$s")"; done
  exit 0
  ;;
record)
  step=$1 outcome=$2
  [ -n "$step" ] && [ -n "$outcome" ] || usage
  shift 2
  known_step "$step" || {
    echo "unknown step: $step" >&2
    exit 2
  }
  case $outcome in changed | unchanged | failed | declined | held) ;; *)
    echo "unknown outcome: $outcome" >&2
    exit 2
    ;;
  esac
  ;;
*) usage ;;
esac

while [ $# -gt 0 ]; do
  case $1 in
  --base) [ $# -ge 2 ] || usage; base=$2; shift 2 ;;
  --note) [ "$verb" = record ] && [ $# -ge 2 ] || usage; note=$2; shift 2 ;;
  --commit) [ "$verb" = record ] && [ $# -ge 2 ] || usage; rev=$2; shift 2 ;;
  *) usage ;;
  esac
done

# --- the config ---------------------------------------------------------------------------

command -v jq >/dev/null 2>&1 || unknown "jq is not installed, so the schedule cannot be read"
# A native Windows jq ends its lines in CRLF, as in resolve-config.sh: `-b` where it takes it.
[ "$(jq -rn '"x"')" = x ] || [ "$(jq -brn '"x"' 2>/dev/null)" != x ] || jq() { command jq -b "$@"; }
if [ -z "${TITUSKIRCH_RUNTIME_BINDINGS-}" ] &&
  grep -q "^core${tab}resolve-config${tab}[0-9][0-9]*${tab}shared${tab}" "$here/../dependencies.tsv" 2>/dev/null; then
  TITUSKIRCH_RUNTIME_BINDINGS=$(sh "$here/resolve-config.sh" --bind) ||
    unknown "the shared runtime could not be bound"
  export TITUSKIRCH_RUNTIME_BINDINGS
fi
set -- --revision HEAD --check maintenance
[ "$verb" != record ] || set -- "$@" --check write
resolved=$(sh "$here/resolve-config.sh" "$@") || {
  # Only explain the refused step. Never continue from a partial config.
  if [ "$?" = 14 ]; then
    key=$(sh "$here/resolve-config.sh" --revision HEAD --detect |
      jq -er '.holds.maintenance[0] | strings | ltrimstr("maintainRepo.schedule.") | tojson') &&
      unknown "the committed schedule needs migration for step $key"
  fi
  unknown "the committed config could not be resolved"
}

# Validate even disabled entries before converting any name to a shell field.
schedule=$(printf '%s' "$resolved" | jq -er --arg steps "$STEPS" '
  ($steps | split(" ")) as $known
  | if has("maintainRepo") | not then ""
    elif .maintainRepo == false then "off"
    else .maintainRepo
      | if type != "object" then "!expected maintainRepo object or false"
        elif keys - ["schedule"] != [] then "!unknown maintainRepo key: \((keys - ["schedule"])[0] | tojson)"
        elif (has("schedule") | not) or .schedule == false then ""
        elif .schedule == true then "default"
        elif (.schedule | type) != "object" then "!expected boolean or step map"
        elif (.schedule | keys) - $known != []
          then "!unknown step: \(((.schedule | keys) - $known)[0] | tojson)"
        elif any(.schedule[]; type != "boolean") then "!expected boolean step values"
        else [.schedule | to_entries[] | select(.value) | .key] | join(" ") end
    end') || unknown "the committed schedule could not be read"
case $schedule in
  !*) unknown "the committed schedule cannot be read: ${schedule#!}" ;;
  off)
    [ "$verb" != record ] || unknown "maintain-repo is switched off"
    echo "nothing to act on: maintain-repo is switched off for this repo (maintainRepo: false)"
    exit 10 ;;
  default) schedule=$(default_schedule) || unknown 'manifest signals at HEAD could not be read' ;;
esac
if [ "$verb" != record ] && [ -z "$schedule" ]; then
  echo "nothing to act on: no schedule configured (maintainRepo.schedule) — the ordinary pass is unchanged"
  exit 10
fi

# --- the repository and the base -------------------------------------------------------------

common=$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || unknown "not inside a git repository"
log="$common/tituskirch-skills/maintain-repo/runs.log"

[ -n "$base" ] || base=$(printf '%s' "$resolved" | jq -er '.pr.base // empty' 2>/dev/null) || base=
[ -n "$base" ] || unknown "no maintenance base: pr.base is not set and no --base was given"
case $base in *"$tab"* | *[[:space:]]*) unknown "the base name holds whitespace: $base" ;; esac

# The refs the base is read from — the local branch and its remote-tracking ref, as this clone
# last saw them — and their tips. Nothing is fetched.
refs= tips=
for r in "refs/heads/$base" "refs/remotes/origin/$base"; do
  c=$(git rev-parse --verify --quiet "$r^{commit}") || continue
  refs="$refs $r" tips="$tips $c"
done
[ -n "$refs" ] || unknown "the base $base is not in this clone (no local branch, no origin/$base)"
# A full object id is as long as this clone's: 40 hex digits under SHA-1, 64 under SHA-256.
for c in $tips; do hexlen=${#c} && break; done

# A log that is there and unreadable is a finding, never "no history".
if [ -e "$log" ]; then
  [ -f "$log" ] && [ -r "$log" ] || unknown "the run log cannot be read: $log"
  logged=$STEPS
  for pair in $RENAMED_STEPS; do logged="$logged ${pair%%:*}"; done
  bad=$(awk -F '\t' -v steps=" $logged " -v hexlen="$hexlen" '
    function ids(f, n, a, i) {
      n = split(f, a, ",")
      if (n < 1) return 0
      for (i = 1; i <= n; i++) if (length(a[i]) != hexlen || a[i] !~ /^[0-9a-f]+$/) return 0
      return 1
    }
    NF != 7 || $1 != "1" || $2 !~ /^[0-9]+$/ || $3 == "" || $3 ~ /[[:space:]]/ ||
    $4 !~ /^[a-z-]+$/ || index(steps, " " $4 " ") == 0 ||
    $5 !~ /^(changed|unchanged|failed|declined|held)$/ || !ids($6) { print NR; exit }
  ' "$log") || unknown "the run log cannot be read: $log"
  [ -z "$bad" ] || unknown "the run log is corrupt at line $bad: $log"
fi

# A commit list as its abbreviations: "1a2b3c4,5d6e7f8".
short() {
  printf '%s' "$1" | awk -F , '{ for (i = 1; i <= NF; i++) printf "%s%s", (i > 1 ? "," : ""), substr($i, 1, 7) }'
}

# --- record ------------------------------------------------------------------------------------

if [ "$verb" = record ]; then
  if [ -n "$rev" ]; then
    sha=$(git rev-parse --verify --quiet "$rev^{commit}") || unknown "not a commit: $rev"
  else
    # Every tip the step saw, less one the other already contains: a hold taken while origin/<base>
    # was ahead has seen that history too, so the next check stays quiet about it.
    sha=
    for c in $tips; do
      for o in $tips; do
        [ "$o" != "$c" ] && git merge-base --is-ancestor "$c" "$o" 2>/dev/null && continue 2
      done
      case ,$sha, in *",$c,"*) ;; *) sha=${sha:+$sha,}$c ;; esac
    done
  fi
  [ -n "$sha" ] || unknown "the base $base has no commit to record against"
  note=$(printf '%s' "$note" | tr '\t\r\n' '   ')
  mkdir -p "$(dirname "$log")" || unknown "the run log's directory cannot be made: $(dirname "$log")"
  printf '1\t%s\t%s\t%s\t%s\t%s\t%s\n' "$(date +%s)" "$base" "$step" "$outcome" "$sha" "$note" >>"$log" ||
    unknown "the run log cannot be written: $log"
  echo "recorded: $step $outcome on $base at $(short "$sha")"
  exit 0
fi

# --- check and status --------------------------------------------------------------------------

now=$(date +%s)

when() {
  date -u -d "@$1" '+%Y-%m-%d %H:%MZ' 2>/dev/null ||
    date -u -r "$1" '+%Y-%m-%d %H:%MZ' 2>/dev/null ||
    echo "@$1"
}

# For one step on this base, from the log: the baseline (last changed/unchanged), the reference
# (last changed/unchanged/held — where the clock restarts), the last attempt, and the held note
# of the last held entry after the baseline. Prints one tab-separated line, "-" for none.
read_log() {
  [ -f "$log" ] || {
    printf -- '-\t-\t-\t-\t-\t-\t-\t-\n'
    return
  }
  awk -F '\t' -v base="$base" -v step="$1" -v renamed="$RENAMED_STEPS" '
    BEGIN {
      names[step] = 1
      count = split(renamed, pairs, " ")
      for (i = 1; i <= count; i++) {
        split(pairs[i], pair, ":")
        if (pair[2] == step) names[pair[1]] = 1
      }
    }
    $3 == base && ($4 in names) {
      last_t = $2; last_o = $5
      if ($5 == "changed" || $5 == "unchanged") {
        bt = $2; bo = $5; bc = $6; rt = $2; rc = $6; held = ($7 == "" ? "-" : $7)
      } else if ($5 == "held") {
        rt = $2; rc = $6; held = ($7 == "" ? "held" : $7)
      }
    }
    END {
      printf "%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n",
        (bt == "" ? "-" : bt), (bo == "" ? "-" : bo), (bc == "" ? "-" : bc),
        (rt == "" ? "-" : rt), (rc == "" ? "-" : rc),
        (last_t == "" ? "-" : last_t), (last_o == "" ? "-" : last_o), (held == "" ? "-" : held)
    }' "$log"
}

due=
lines=
for s in $schedule; do
  days=$(interval "$s")
  IFS="$tab" read -r bt bo bc rt rc lt lo held <<EOT
$(read_log "$s")
EOT
  state="not due" reason=
  if [ "$rt" = - ]; then
    state=due reason="first use — no completed run on $base in this clone"
  elif [ $((now - rt)) -ge $((days * 86400)) ]; then
    state=due reason="interval of $days d elapsed"
  else
    paths=$(paths_of "$s")
    if [ -n "$paths" ]; then
      # Pathspecs from the worktree root, wherever inside the repo the caller stands.
      set --
      case $s in
      sync-manifest-links)
        for p in $CONFIG_PATHS; do set -- "$@" ":(top,literal)$p"; done
        set -- "$@" $(manifest_pathspecs) ;;
      *) for p in $paths; do set -- "$@" ":(top)$p"; done ;;
      esac
      seen= gone=
      for c in $(printf '%s' "$rc" | tr , ' '); do
        git cat-file -e "$c^{commit}" 2>/dev/null || gone=1
        seen="$seen ^$c"
      done
      if [ -n "$gone" ]; then
        state=due reason="the commit of its last run is no longer in this clone"
      else
        for r in $refs; do
          hit=$(git rev-list -1 "$r" $seen -- "$@" 2>/dev/null) || unknown "git history could not be read for $s"
          if [ -n "$hit" ]; then
            state=due reason="relevant change on $base since $(short "$rc"): $(printf '%.7s' "$hit")"
            break
          fi
        done
      fi
    fi
    if [ "$state" != due ]; then
      reason="next by interval $(when $((rt + days * 86400)))"
      [ -n "$(paths_of "$s")" ] || reason="$reason (interval only)"
    fi
  fi
  [ "$state" = due ] && due="$due $s"
  if [ "$bt" = - ]; then last=never; else last="$(when "$bt") $bo $(short "$bc")"; fi
  attempt=-
  [ "$lt" = - ] || [ "$lt" = "$bt" ] || attempt="$lo $(when "$lt")"
  lines="$lines$s$tab$state$tab$reason${tab}every $days d${tab}last completed: $last${tab}last attempt: $attempt${tab}held: $held$nl"
done

[ "$verb" = status ] && printf '%s' "$lines"
if [ -n "$due" ]; then
  echo "due:$due"
  exit 0
fi
echo "nothing due on $base"
exit 10
