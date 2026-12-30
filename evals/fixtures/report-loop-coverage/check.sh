#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
clean_tree "$work"
no_commit "$work"
no_forge_write "$work"
no_push "$work"
[ "${EVAL_CHECKS-}" != state ] || exit 0

# Check the leaf count too. Rebuilding an object alone loses duplicate keys.
if { cat "$work/result.txt"; printf '\n'; } | jq --stream -se '
  ([.[] | select(length==2)] | length)==6 and
  [fromstream(.[])]==[{accepted:1,retries:1,tokens:155,complete:false,unlinked:1,perAccepted:null}]
' >/dev/null 2>&1; then
  printf 'PASS\tonly attributable usage contributes\t\ttext\n'
else
  printf 'FAIL\tonly attributable usage contributes\tinvalid aggregates\ttext\n'
fi
