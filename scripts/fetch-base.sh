#!/bin/sh
# fetch-base.sh <remote> [<branch>|''] [<more branches, such as '*'>]
# No branch: dev, else the remote's default. Prints "<commit> <branch>" and writes tracking refs only.
# Exit 1: no such base. Exit 3: connection lost at any step. Exit 4: a tracking ref cannot be written.
# On 3 and 4 it prints " <branch>" once the remote gave the choice, and no commit.
remote=$1 base=${2-} more=${3-} at=refs/remotes/$1 gone= got=0
stuck() { echo " $base"; exit 4; }
live=$(git ls-remote --symref "$remote" HEAD "refs/heads/${base:-dev}" ${more:+"refs/heads/$more"}) || exit 3
if printf '%s\n' "$live" | grep -q "[[:space:]]refs/heads/${base:-dev}\$"; then base=${base:-dev}
elif [ -n "$base" ]; then echo "$base is not on $remote" >&2; exit 1
else
  gone=dev/. base=$(printf '%s\n' "$live" | sed -n 's|^ref: refs/heads/\(.*\)[[:space:]]HEAD$|\1|p')
  [ -n "$base" ] || { echo "$remote names no default branch" >&2; exit 1; }
fi
# A ref on the path of a live branch is stale and blocks it ("dev/." drops a deleted dev).
# A symbolic one redirects the write.
{ printf '%s\n' "$live" "- refs/heads/$base" "- refs/heads/$gone" ''
  git for-each-ref --format='%(refname) %(symref)' "$at/"; } | awk -v at="$at/" '
  !NF { old = 1; next }
  !old && !sub("^refs/heads/", at, $2) { next }
  { p = old ? $1 : $2; hit = p in above || $2 && p in live
    if (!old) live[p]
    while (sub("/[^/]*$", "", p)) if (!old) above[p]; else if (p in live) hit = 1
    if (old && hit) print "delete " $1 }' | git update-ref --no-deref --stdin || stuck
# Configured mappings can name local branches. The empty refmap keeps them out.
git fetch -q --no-tags --no-prune --no-recurse-submodules --no-write-fetch-head --refmap= "$remote" \
  "+refs/heads/$base:$at/$base" ${more:+"+refs/heads/$more:$at/$more"} || got=$?
# Git exits 1 on a local ref. The rest is the connection, unless the branch just went away.
[ $got != 1 ] || stuck
[ $got = 0 ] || { git ls-remote -q --exit-code "$remote" "refs/heads/$base" >/dev/null; [ $? != 2 ] || exit 1; }
# Offline readers follow these refs.
[ -z "$gone" ] || git symbolic-ref "$at/HEAD" "$at/$base" || stuck
[ $got = 0 ] || { echo " $base"; exit 3; }
tip=$(git rev-parse --verify "$at/$base^{commit}") || stuck
echo "$tip $base"
