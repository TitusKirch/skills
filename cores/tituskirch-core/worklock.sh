#!/bin/sh
# skill-capability: worklock 1
# The work loops' single-flight lock, as one command per step.
#
#   worklock.sh id                               print a new run id
#   worklock.sh acquire   <lock> <run> [issue]   0 acquired · 10 held · 11 orphaned
#   worklock.sh heartbeat <lock> <run> [issue [claim]]   0 refreshed · 12 not this run's
#   worklock.sh release   <lock> <run>           0 released · 12 not this run's
#   worklock.sh judge     <lock>                 0 free · 10 held · 11 orphaned
#   worklock.sh wait      <lock> <run> <issue> [began]   acquire a gate: or push: lock, waiting
#   worklock.sh watch     <lock> <seconds>       0 moved · released · quiet · absent · unreadable
#   worklock.sh reap      <lock> <worker run>    0 reaped · free · 12 not that worker's
#
# <lock> is one of the locks the spec names:
#   implement | review | refine        a loop's drain lock
#   implement:<ref> | review:<ref>     a loop's lock on one issue
#   refine:<ref>                       refine-issue's lock on one issue
#   tree                               the implement loop's lock on THIS working tree
#   store                              the `local` tracker's store lock
#   gate:<branch> | push:<branch>      the two sides of a shared branch's gate lock
#
# The last pair is held by several runs at once, one record each. A gate is `held` (10) while
# a live push waits or lands; a push is `held` (10) while a live gate runs — its record stays
# and keeps new gates out, so the caller repeats the same call until it is 0. Past one window
# of waiting that 0 reads `overtaking`. A record past the window holds nobody back; it is
# reported like any other orphan.
#
# `wait` repeats that call for about nine minutes, the most one command of a client may take.
# Still held, it ends with `began=` and `left=`: call it again with that `began` while `left`
# is not 0. At 0 the window is over, and a gate gives up.
#
# `watch` blocks until another run's lock is stamped anew (`moved`) or is gone (`released`), at
# most <seconds> (`quiet`). A loop's name watches its drain lock and all its issue locks, and any
# one of them ends it. With no lock (`absent`), or none with a stamp it can read (`unreadable`),
# it returns at once. It takes nothing.
#
# The first line it prints is the verdict; for a lock somebody else holds the lines after it
# are that lock's path, its owner record, its age and the window it was judged under. Exit 2
# is a call it cannot serve: a bad verb, a bad lock name, an issue lock without an issue, a lock
# it cannot write or remove.
#
# It is a script, not a recipe, for two reasons. A lock is three operations that have to be
# exactly right — an atomic `mkdir`, a stamp written by rename, a release only by the run
# that took it — and prose copied into a shell drifts. And a client that checks each command
# before it runs refuses the recipe's quoting and treats `.git/` as off limits, so an
# unattended run could take a lock and never give it back.
#
# `reap` is for the drain that started a worker and saw it end: it removes the issue lock, or the
# gate: or push: record, that still names that worker's run on this host. Any other record is
# `foreign` (12) and stays, a replacement holder's included. No drain, tree or store lock.
#
# Apart from that it never removes a lock it does not own. An orphaned lock is reported, with
# the command a person would run; taking it over is three steps, not one, and two runs doing
# that at once both end up inside.

set -u

usage() {
  sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//' >&2
  exit 2
}

verb=${1-}
[ -n "$verb" ] || usage

retry_acquire() {
  # region dispatch
  checker=${TITUSKIRCH_RUNTIME_CHECKER-}
  if [ -n "$checker" ]; then
    if [ ! -r "$checker" ] || [ "$(cksum < "$checker")" != "$TITUSKIRCH_RUNTIME_CHECKER_SUM" ]; then
      echo 'worklock: unavailable — the validated dependency checker changed' >&2
      return 1
    fi
    sh "$checker" "${checker%/templates/check-dependencies.sh}" --shared-helper worklock acquire "$@"
    return "$?"
  fi
  # endregion dispatch
  sh "$0" acquire "$@"
}

if [ "$verb" = id ]; then
  # Unique per run: the second, a pid and four random bytes — two runs started in the same
  # second on one host still differ.
  printf '%s-%s-%s\n' "$(date +%s)" "$$" "$(od -An -N4 -tx4 /dev/urandom 2>/dev/null | tr -d ' \n')"
  exit 0
fi

name=${2-}
run=${3-}
case $verb in
acquire | heartbeat | release) [ -n "$name" ] && [ -n "$run" ] || usage ;;
reap)
  case $name in implement:* | review:* | refine:* | gate:* | push:*) ;; *) usage ;; esac
  [ -n "$run" ] || usage
  ;;
judge) [ -n "$name" ] || usage ;;
wait)
  case $name in gate:* | push:*) ;; *) usage ;; esac
  [ -n "$run" ] && [ -n "${4-}" ] || usage
  began=${5-}
  case $began in *[!0-9]*) usage ;; esac
  tries=0
  while
    said=$(retry_acquire "$name" "$run" "$4")
    got=$?
    [ "$got" -eq 10 ]
  do
    now=$(date +%s)
    began=${began:-$now}
    window=$(printf '%s\n' "$said" | sed -n 's/^window=//p' | tail -n 1)
    left=$((began + window - now))
    [ "$left" -gt 0 ] || left=0
    if [ "$left" -eq 0 ] || [ "$tries" -eq 27 ]; then break; fi
    tries=$((tries + 1))
    if [ "$left" -lt 20 ]; then sleep "$left"; else sleep 20; fi
  done
  printf '%s\n' "$said"
  [ "$got" -ne 10 ] || printf 'began=%s\nleft=%s\n' "$began" "$left"
  exit "$got"
  ;;
watch)
  [ -n "$name" ] || usage
  case $run in '' | *[!0-9]*) usage ;; esac
  ;;
*) usage ;;
esac

if [ "$verb" = heartbeat ] && [ $# -gt 4 ]; then
  case $name in implement:* | review:* | refine:*) ;; *) usage ;; esac
  case $5 in '' | *[!A-Za-z0-9._:-]*) usage ;; esac
  [ $# -eq 5 ] && [ "$4" = "${name#*:}" ] || usage
fi

common=$(git rev-parse --git-common-dir 2>/dev/null) || {
  echo "worklock: not inside a git repository" >&2
  exit 2
}
base="$common/tituskirch-skills/work"

issue=
case $name in
implement | review | refine) lock="$base/$name.lock" ;;
implement:* | review:* | refine:*)
  issue=${name#*:}
  ref=$(printf '%s' "$issue" | tr -c 'A-Za-z0-9._-' '_')
  # An issue lock without an issue is `…/implement/.lock`: one name every run with a lost
  # variable would win.
  case $ref in
  '' | . | ..)
    echo "worklock: an issue lock needs an issue ref, got '$issue'" >&2
    exit 2
    ;;
  esac
  lock="$base/${name%%:*}/$ref.lock"
  ;;
tree)
  # Per working tree: a linked worktree resolves --git-dir to its own.
  lock="$(git rev-parse --git-dir)/tituskirch-skills/work/tree.lock"
  ;;
store) lock="$base/store.lock" ;;
gate:* | push:*)
  # Percent-encoded byte by byte: `release/1.x` and `release_1.x` are two branches, and one
  # must never wait for the other's gates.
  branch=$(printf '%s' "${name#*:}" | od -An -v -tu1 | awk '{
    for (i = 1; i <= NF; i++) {
      c = $i + 0
      safe = (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c == 45 || c == 46 || c == 95
      printf(safe ? "%c" : "%%%02X", c)
    }
  }')
  case $branch in
  '' | . | ..)
    echo "worklock: a ${name%%:*} lock needs a branch, got '${name#*:}'" >&2
    exit 2
    ;;
  esac
  # Encoding triples a byte, so a name Git accepts can outgrow the 255 a path component may
  # have. Its hash stands in then; no encoded name starts with `%long-`.
  if [ "${#branch}" -gt 255 ]; then
    branch=$(printf '%s' "${name#*:}" | git hash-object --stdin) || exit 2
    branch="%long-$branch"
  fi
  # One record per run: several runs hold the same name at once.
  lock="$base/${name%%:*}/$branch/$(printf '%s' "$run" | tr -c 'A-Za-z0-9._-' '_').lock"
  ;;
*) usage ;;
esac
# A drain's tree lock names the issue its worker is on; an issue lock names its own.
[ $# -ge 4 ] && issue=$4
owner="$lock/owner"
field() { sed -n "s/^$1=//p" "$owner" 2>/dev/null | head -n 1; }

# The window: WORKLOCK_STALE_AFTER, else `work.lock.staleAfter` of the resolved config (the
# resolver ships beside this script), else four hours. Seconds.
window=${WORKLOCK_STALE_AFTER-}
if [ -z "$window" ]; then
  resolver="$(dirname "$0")/resolve-config.sh"
  if [ -f "$resolver" ]; then
    window=$(sh "$resolver" --get work.lock.staleAfter 2>/dev/null)
  # region dispatch
  elif [ -n "${TITUSKIRCH_RUNTIME_CHECKER-}" ]; then
    echo 'worklock: unavailable — the validated resolver is missing' >&2
    exit 1
  # endregion dispatch
  fi
fi
case $window in '' | *[!0-9]*) window=14400 ;; esac

holder() { sed -n 's/^run=//p' "$owner" 2>/dev/null | head -n 1; }

hc_core() {
  core_status=$(hc server status --json 2>/dev/null) || return 1
  printf '%s\n' "$core_status" | jq -ber '.core.id | strings | select(test("^[a-zA-Z0-9_-]+$"))' 2>/dev/null
}

hc_terminal() {
  terminal_status=$(hc get --json "$1" 2>/dev/null) || return 1
  printf '%s\n' "$terminal_status" | jq -ber --arg address "$1" --arg state "$2" '
    select(.address == $address and .state == $state) | .created_ms | numbers' 2>/dev/null
}

record_terminal() {
  case $name in gate:* | push:*) return ;; esac
  case ${HC_TERMINAL_ID-} in t?*) ;; *) return ;; esac
  case $HC_TERMINAL_ID in *[!a-z0-9]*) return ;; esac
  core=$(hc_core) && created=$(hc_terminal "$HC_TERMINAL_ID" live) &&
    printf 'terminal=%s\ncore=%s\ncreated=%s\n' "$HC_TERMINAL_ID" "$core" "$created"
}

stamp() {
  {
    printf 'host=%s\nrun=%s\nissue=%s\nrefreshed=%s\n' "$(uname -n)" "$run" "$issue" "$(date +%s)"
    [ -z "$since" ] || printf 'since=%s\n' "$since"
    [ -z "${1-}" ] || printf 'claim=%s\n' "$1"
    [ -z "$terminal_record" ] || printf '%s\n' "$terminal_record"
  } >"$owner.tmp" && mv "$owner.tmp" "$owner"
}

record_field() { printf '%s\n' "$record" | sed -n "s/^$1=//p" | head -n 1; }

finished_owner() {
  case $name in gate:* | push:*) return 1 ;; esac
  terminal=$(record_field terminal)
  case $terminal in t?*) ;; *) return 1 ;; esac
  case $terminal in *[!a-z0-9]*) return 1 ;; esac
  core=$(record_field core)
  created=$(record_field created)
  [ -n "$core" ] && [ -n "$created" ] && [ -n "$(record_field run)" ] &&
    [ "$(record_field host)" = "$(uname -n)" ] &&
    [ "$(hc_core)" = "$core" ] &&
    [ "$(hc_terminal "$terminal" finished)" = "$created" ] &&
    [ "$(hc_core)" = "$core" ] &&
    [ "$(cat "$owner" 2>/dev/null)" = "$record" ]
}

judge() {
  now=$(date +%s)
  record=$(cat "$owner" 2>/dev/null)
  at=$(record_field refreshed)
  cause=
  case $at in
  '' | *[!0-9]*)
    if [ -e "$owner" ]; then
      at=$now # a record this cannot parse: a live holder, never an orphan
    else
      # no record yet: the first stamp is in flight, so the directory's own age answers
      at=$(stat -c %Y "$lock" 2>/dev/null || stat -f %m "$lock" 2>/dev/null || echo "$now")
    fi
    ;;
  *) if [ $((now - at)) -le "$window" ] && finished_owner; then
       cause="hc terminal $terminal finished"
     fi ;;
  esac
  age=$((now - at))
  if [ "$age" -le "$window" ] && [ -z "$cause" ]; then
    verdict=held; status=10
  else
    verdict=orphaned; status=11
  fi
  echo "$verdict"
  echo "path=$lock"
  [ -z "$record" ] || printf '%s\n' "$record"
  echo "age=$age"
  echo "window=$window"
  [ -z "$cause" ] || echo "cause=$cause"
  [ "$verdict" = orphaned ] && echo "remove=rm -rf '$lock'   # a person's call, never a run's"
  return "$status"
}

# Judge every lock in directory $1 into $found (0 none, 10 a live one, 11 orphaned ones only)
# and $said, their reports.
survey() {
  found=0 said=
  for peer in "$1"/*.lock; do
    [ -d "$peer" ] || continue
    one=$(
      lock=$peer owner=$peer/owner
      judge
    )
    is=$?
    [ -d "$peer" ] || continue # released while it was read
    said="$said
$(printf '%s\n' "$one" | sed 1d)"
    if [ "$is" -eq 10 ]; then found=10; elif [ "$found" -eq 0 ]; then found=11; fi
  done
}

if [ "$verb" = reap ]; then
  case $lock in /*) ;; *) lock="$(pwd -P)/$lock" ;; esac
  [ -d "$lock" ] || { echo free; exit 0; }
  cd -P "$lock" || exit 2
  foreign() {
    printf 'foreign\npath=%s\n' "$lock"
    [ -z "${1-}" ] || printf '%s\n' "$1"
    exit 12
  }
  [ -f owner ] || foreign
  said=$(cat owner) || { echo "worklock: cannot read $lock/owner" >&2; exit 2; }
  [ "$lock" -ef . ] || foreign
  recorded_run=$(printf '%s\n' "$said" | sed -n 's/^run=//p')
  recorded_host=$(printf '%s\n' "$said" | sed -n 's/^host=//p')
  [ "$recorded_run" = "$run" ] && [ "$recorded_host" = "$(uname -n)" ] || foreign "$said"
  # A replacement at the same path has its own stamp, outside this directory.
  rm -f owner.tmp owner || exit 2
  [ "$lock" -ef . ] || foreign
  if ! rmdir "$lock" 2>/dev/null; then
    [ "$lock" -ef . ] || foreign
    echo "worklock: cannot remove $lock" >&2
    exit 2
  fi
  printf 'reaped\npath=%s\n%s\n' "$lock" "$said"
  exit 0
fi

# Preserve when a push began to wait across re-stamps.
since=$(field since)
terminal_record=

keep_terminal() {
  terminal_record=$(sed -n '/^terminal=/p; /^core=/p; /^created=/p' "$owner" 2>/dev/null)
}

case $verb:$name in
judge:gate:* | judge:push:*)
  survey "$(dirname "$lock")"
  case $found in 0) echo free ;; 10) echo "held$said" ;; 11) echo "orphaned$said" ;; esac
  exit "$found"
  ;;
acquire:gate:* | acquire:push:*)
  # A repeated call keeps the issue the record names unless it names one itself.
  [ $# -ge 4 ] || issue=$(field issue)
  ;;
esac

case $verb:$name in
acquire:gate:*)
  if [ -d "$lock" ]; then
    stamp || exit 2
    echo acquired
    exit 0
  fi
  # Record first, look second — on both sides. Of a gate and a push arriving together at least
  # one then sees the other, and the gate is the one that steps back.
  mkdir -p "$lock" && stamp || exit 2
  survey "$base/push/$branch"
  if [ "$found" -eq 10 ]; then
    rm -rf "$lock" || exit 2
    echo "held$said"
    exit 10
  fi
  echo "acquired$said"
  exit 0
  ;;
acquire:push:*)
  now=$(date +%s)
  case $since in '' | *[!0-9]*) since=$now ;; esac
  mkdir -p "$lock" && stamp || exit 2
  survey "$base/gate/$branch"
  if [ "$found" -eq 10 ]; then
    if [ $((now - since)) -lt "$window" ]; then
      echo "held$said"
      exit 10
    fi
    echo "overtaking$said"
    exit 0
  fi
  echo "acquired$said"
  exit 0
  ;;
esac

case $verb in
judge)
  if [ -d "$lock" ]; then judge; exit $?; fi
  echo free
  ;;

watch)
  deadline=$(($(date +%s) + run))
  # One line per lock with a readable stamp: the stamp, then the path. The locks are listed
  # anew on every call, so a worker that starts during the wait counts too.
  stamps() {
    for one in "$lock" "$base/$name"/*.lock; do
      owner=$one/owner
      at=$(field refreshed)
      case $at in '' | *[!0-9]*) ;; *) printf '%s %s\n' "$at" "$one" ;; esac
    done
  }
  before=$(stamps)
  if [ -z "$before" ]; then
    for one in "$lock" "$base/$name"/*.lock; do [ ! -d "$one" ] || { echo unreadable; exit 0; }; done
    echo absent
    exit 0
  fi
  while left=$((deadline - $(date +%s))) && [ "$left" -gt 0 ]; do
    if [ "$left" -lt 10 ]; then sleep "$left"; else sleep 10; fi
    now=$(stamps)
    [ "$now" != "$before" ] || continue
    # Fewer lines: one of them is gone.
    if [ "$(printf '%s' "$now" | grep -c .)" -lt "$(printf '%s' "$before" | grep -c .)" ]; then echo released; else echo moved; fi
    exit 0
  done
  echo quiet
  ;;

acquire)
  mkdir -p "$(dirname "$lock")" || exit 2
  # Earlier copies kept each loop's drain lock loose in the common dir. While both names
  # are live they split what the lock should hold together, so the old one is retired here.
  case $name in
  implement) rm -f "$common/implement.lock" 2>/dev/null ;;
  review) rm -f "$common/tituskirch-work-review-queue.lock" 2>/dev/null ;;
  esac
  mkdir_version=$(LC_ALL=C mkdir --version 2>/dev/null)
  make_lock() {
    case $mkdir_version in
    'mkdir (uutils coreutils)'*)
      # uutils can return success on a racing mkdir, but -v only reports creation.
      created=$(mkdir -v "$lock") && [ -n "$created" ]
      ;;
    *) mkdir "$lock" ;;
    esac
  }
  # A failed mkdir is contention only while the lock is there. Where it is not, the second try
  # tells a lock released in between from a directory this run cannot write.
  if make_lock 2>/dev/null || { [ ! -d "$lock" ] && why=$(make_lock 2>&1); }; then
    terminal_record=$(record_terminal)
    stamp || exit 2
    echo acquired
  elif [ "$(holder)" = "$run" ]; then
    # This run already holds it — a step repeated, not a second run.
    keep_terminal
    stamp "$(field claim)" || exit 2
    echo acquired
  elif [ -d "$lock" ]; then
    judge
    exit $?
  else
    echo "worklock: cannot create $lock: ${why-}" >&2
    exit 2
  fi
  ;;

heartbeat)
  if [ -d "$lock" ] && [ "$(holder)" = "$run" ]; then
    # Keep the issue the record names unless this call names one.
    [ $# -ge 4 ] || issue=$(sed -n 's/^issue=//p' "$owner" 2>/dev/null | head -n 1)
    claim=$(field claim)
    if [ -n "${5-}" ] && [ -n "$claim" ] && [ "$5" != "$claim" ]; then
      echo "worklock: claim already recorded for $name" >&2
      exit 2
    fi
    keep_terminal
    stamp "${5-$claim}" || exit 2
    echo refreshed
  else
    # A foreign id means the lock was removed and retaken behind this run's back: stop
    # before the next tracker write.
    echo foreign
    echo "path=$lock"
    [ -f "$owner" ] && cat "$owner"
    exit 12
  fi
  ;;

release)
  if [ -d "$lock" ] && [ "$(holder)" = "$run" ]; then
    case $lock in
    */tituskirch-skills/work/*.lock) rm -rf "$lock" || exit 2 ;;
    *) exit 2 ;;
    esac
    echo released
  else
    echo foreign
    echo "path=$lock"
    [ -f "$owner" ] && cat "$owner"
    exit 12
  fi
  ;;
esac
