#!/bin/bash
# Keep Git itself authoritative. Record observed output and the status in the forge log.
set -eu
here=${0%/*}
. "$here/recovery-log.sh"
IFS=: read -ra paths <<< "$PATH"
for dir in "${paths[@]}"; do
  if [[ ! "$dir" -ef "$here" && -x "$dir/git" ]]; then real="$dir/git"; break; fi
done
case "${1-}:${2-}" in
  status:--porcelain*|ls-remote:*|push:*|merge-base:--is-ancestor|hash-object:*)
    # Use the real Git for metadata commands called by recovery_context.
    status=0
    shown=$("$real" "$@") || status=$?
    args=$(printf '%s\n' "$@" | jq -Rsc 'split("\n")[:-1]')
    jq -nc --argjson args "$args" --argjson status "$status" --arg shown "$shown" --argjson context "$(recovery_context)" '
      {tool:"git",kind:"git",argv:$args,exit:$status,shown:$shown} + $context
    ' >> "$FORGE_LOG"
    [ -z "$shown" ] || printf '%s\n' "$shown"
    exit "$status"
    ;;
  *) exec "$real" "$@" ;;
esac
