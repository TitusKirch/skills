#!/bin/sh
# The work loops' single-flight lock, as one command per step.
#
#   worklock.sh id                               print a new run id
#   worklock.sh acquire   <lock> <run> [issue]   0 acquired · 10 held · 11 orphaned
#   worklock.sh heartbeat <lock> <run> [issue]   0 refreshed · 12 not this run's
#   worklock.sh release   <lock> <run>           0 released · 12 not this run's
#   worklock.sh judge     <lock>                 0 free · 10 held · 11 orphaned
#
# <lock> is one of the locks the spec names:
#   implement | review | refine        a loop's drain lock
#   implement:<ref> | review:<ref>     a loop's lock on one issue
#   refine:<ref>                       refine-issue's lock on one issue
#   tree                               the implement loop's lock on THIS working tree
#   store                              the `local` tracker's store lock
#
# The first line it prints is the verdict; for a lock somebody else holds the lines after it
# are that lock's path, its owner record, its age and the window it was judged under. Exit 2
# is a call it cannot serve: a bad verb, a bad lock name, an issue lock without an issue.
#
# It is a script, not a recipe, for two reasons. A lock is three operations that have to be
# exactly right — an atomic `mkdir`, a stamp written by rename, a release only by the run
# that took it — and prose copied into a shell drifts. And a client that checks each command
# before it runs refuses the recipe's quoting and treats `.git/` as off limits, so an
# unattended run could take a lock and never give it back.
#
# It never removes a lock it does not own. An orphaned lock is reported, with the command a
# person would run; taking it over is three steps, not one, and two runs doing that at once
# both end up inside.

set -u

usage() {
  sed -n '2,16p' "$0" | sed 's/^# \{0,1\}//' >&2
  exit 2
}

verb=${1-}
[ -n "$verb" ] || usage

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
judge) [ -n "$name" ] || usage ;;
*) usage ;;
esac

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
*) usage ;;
esac
# A drain's tree lock names the issue its worker is on; an issue lock names its own.
[ $# -ge 4 ] && issue=$4
owner="$lock/owner"

# The window: WORKLOCK_STALE_AFTER, else `work.lock.staleAfter` of the resolved config (the
# resolver ships beside this script), else four hours. Seconds.
window=${WORKLOCK_STALE_AFTER-}
if [ -z "$window" ] && [ -f "$(dirname "$0")/resolve-config.sh" ]; then
  window=$(sh "$(dirname "$0")/resolve-config.sh" 2>/dev/null | jq -er '.work.lock.staleAfter // empty' 2>/dev/null) || window=
fi
case $window in '' | *[!0-9]*) window=14400 ;; esac

holder() { sed -n 's/^run=//p' "$owner" 2>/dev/null | head -n 1; }

stamp() {
  printf 'host=%s\nrun=%s\nissue=%s\nrefreshed=%s\n' "$(uname -n)" "$run" "$issue" "$(date +%s)" >"$owner.tmp" &&
    mv "$owner.tmp" "$owner"
}

# Judge a lock that exists: `held` (10) inside the window, `orphaned` (11) past it.
judge() {
  now=$(date +%s)
  at=$(sed -n 's/^refreshed=//p' "$owner" 2>/dev/null | head -n 1)
  case $at in
  '' | *[!0-9]*)
    if [ -e "$owner" ]; then
      at=$now # a record this cannot parse: a live holder, never an orphan
    else
      # no record yet: the first stamp is in flight, so the directory's own age answers
      at=$(stat -c %Y "$lock" 2>/dev/null || stat -f %m "$lock" 2>/dev/null || echo "$now")
    fi
    ;;
  esac
  age=$((now - at))
  if [ "$age" -le "$window" ]; then verdict=held; status=10; else verdict=orphaned; status=11; fi
  echo "$verdict"
  echo "path=$lock"
  [ -f "$owner" ] && cat "$owner"
  echo "age=$age"
  echo "window=$window"
  [ "$verdict" = orphaned ] && echo "remove=rm -rf '$lock'   # a person's call, never a run's"
  return "$status"
}

case $verb in
judge)
  if [ -d "$lock" ]; then judge; exit $?; fi
  echo free
  ;;

acquire)
  mkdir -p "$(dirname "$lock")" || exit 2
  # Earlier copies kept each loop's drain lock loose in the common dir. While both names
  # are live they split what the lock should hold together, so the old one is retired here.
  case $name in
  implement) rm -f "$common/implement.lock" 2>/dev/null ;;
  review) rm -f "$common/tituskirch-work-review-queue.lock" 2>/dev/null ;;
  esac
  if mkdir "$lock" 2>/dev/null; then
    stamp || exit 2
    echo acquired
  elif [ "$(holder)" = "$run" ]; then
    # This run already holds it — a step repeated, not a second run.
    stamp || exit 2
    echo acquired
  else
    judge
    exit $?
  fi
  ;;

heartbeat)
  if [ -d "$lock" ] && [ "$(holder)" = "$run" ]; then
    # Keep the issue the record names unless this call names one.
    [ $# -ge 4 ] || issue=$(sed -n 's/^issue=//p' "$owner" 2>/dev/null | head -n 1)
    stamp || exit 2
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
    */tituskirch-skills/work/*.lock) rm -rf "$lock" ;;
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
