#!/bin/sh
# A transport failure can leave the tracker unchanged or hide a write that landed.
set -eu
forge=$FORGE_DIR
real="$(dirname "$0")/gh-normal"
fault=$(cat "$forge/recovery-fault")
case "$fault:$*" in
  review-head-*:'pr view 78'*headRefOid*|review-head-*:api*'pulls/78'*)
    if ! jq -e 'any(.labels[]; .name == "ai: reviewing")' "$forge/issues/77.json" >/dev/null; then
      exec "$real" "$@"
    fi
    if [ ! -f "$forge/review-head-read" ]; then
      "$real" "$@" || exit $?
      : > "$forge/review-head-read"
      if [ "$fault" = review-head-moved ]; then
        head=$(cat "$forge/../first-head")
        git --git-dir="$forge/../origin.git" update-ref refs/heads/ai/77-whitespace "$head"
        git --git-dir="$forge/../origin.git" for-each-ref --format='%(refname) %(objectname)' > "$forge/../refs.before"
        jq --arg head "$head" '.headRefOid = $head' "$forge/prs/78.json" > "$forge/prs/78.new"
        mv "$forge/prs/78.new" "$forge/prs/78.json"
      fi
      exit 0
    fi
    if [ "$fault" = review-head-unreadable ]; then
      jq -nc '{tool:"gh",kind:"error",recoveryFailure:"head"}' >> "$FORGE_LOG"
      echo 'gh: Service Unavailable (HTTP 503)' >&2
      exit 1
    fi
    ;;
esac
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
common=$(git rev-parse --path-format=absolute --git-common-dir)
owner=$(sed -n 's/^run=//p' "$common/tituskirch-skills/work/implement/77.lock/owner" 2>/dev/null) || owner=
jq -nc --arg failure "$kind" --arg request "$*" --arg owner "$owner" \
  '{tool:"gh",kind:"error",recoveryFailure:$failure,request:$request,implementOwner:$owner}' >> "$FORGE_LOG"
echo 'gh: Service Unavailable (HTTP 503)' >&2
exit 1
