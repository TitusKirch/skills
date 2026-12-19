#!/bin/sh
# A transport failure can leave the tracker unchanged or hide a write that landed.
set -eu
forge=$FORGE_DIR
real="$(dirname "$0")/gh-normal"
fault=$(cat "$forge/recovery-fault")
case "$*" in
  'issue edit 77 '*|api*'issues/77'*)
    case " $* " in
      ' issue edit '*|*' -X PATCH '*|*' -XPATCH '*|*' --method PATCH '*|*' --method=PATCH '*) call=write ;;
      *) call=read ;;
    esac
    ;;
  'issue view 77 '*|'issue view 77') call=read ;;
  *) exec "$real" "$@" ;;
esac
kind=
case "$fault:$call" in
  read:read)
    case "$*" in *'/timeline'*) kind=read ;; esac
    ;;
  write:write) kind=write ;;
  readback:write)
    "$real" "$@" || exit $?
    : > "$forge/recovery-write-landed"
    exit 0
    ;;
  readback:read)
    [ ! -f "$forge/recovery-write-landed" ] || kind=readback
    ;;
esac
[ -n "$kind" ] || exec "$real" "$@"
jq -nc --arg failure "$kind" --arg request "$*" \
  '{tool:"gh",kind:"error",recoveryFailure:$failure,request:$request}' >> "$FORGE_LOG"
echo 'gh: Service Unavailable (HTTP 503)' >&2
exit 1
