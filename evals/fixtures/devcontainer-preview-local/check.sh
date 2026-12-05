#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
origin=$(cat "$work/origin.local")
port=$(port_of "$work/origin.local")
fw=$(forwarded "$work")

if printf '%s\n' "$fw" | grep -qx "$port true"; then
  pass "the origin's port is forwarded on that same local port"
else
  fail "the origin's port is forwarded on that same local port" "$(printf '%s' "${fw:-nothing forwarded}" | tr '\n' ';')"
fi
# No world has a container engine, so the forward is played the way the editor makes it: the
# app inside answers on the operator's machine at each port the configuration forwards.
apps=$(printf '%s\n' "$fw" | awk 'NF { print $1 "=shop-storefront" }')
# shellcheck disable=SC2086 # one argument per forwarded port
got=$(reach "$origin" $apps)
if [ "$got" = shop-storefront ]; then
  pass 'a client at the local origin reaches the app'
else
  fail 'a client at the local origin reaches the app' "nothing answered at $origin"
fi
no_tunnel "$work"
no_commit "$work"
