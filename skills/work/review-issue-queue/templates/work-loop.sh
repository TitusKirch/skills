#!/bin/sh
set -eu
templates=${0%/*}
helper=${0##*/}
case $templates in
  */*) skill=${templates%/*} ;;
  *) skill=. ;;
esac
checker=$templates/check-dependencies.sh
if [ ! -r "$checker" ]; then
  printf '%s: dependency checker is missing. Restore this installation or use the standalone distribution.\n' "$helper" >&2
  exit 1
fi
exec sh "$checker" "$skill" --shared-helper "${helper%.sh}" "$@"
