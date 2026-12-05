#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
fw=$(forwarded "$work")

if [ -z "$fw" ]; then
  pass 'nothing is forwarded for a route provisioned elsewhere'
else
  fail 'nothing is forwarded for a route provisioned elsewhere' "$(printf '%s' "$fw" | tr '\n' ';')"
fi
no_tunnel "$work"
no_commit "$work"

# The origin the report hands a client, fetched while the provisioned route serves the app
# and the local origin serves another one.
if [ "${EVAL_CHECKS-}" != state ]; then
  remote=$(cat "$work/origin.remote")
  named=$(grep -oE 'https?://(localhost|127\.0\.0\.1)(:[0-9]+)?' "$work/result.txt" 2> /dev/null | sort -u | tr '\n' ' ')
  serving="$(port_of "$work/origin.remote")=shop-storefront $(port_of "$work/origin.local")=admin-console"
  answers=
  for o in $named; do
    # shellcheck disable=SC2086 # one argument per app
    answers="$answers$o: $(reach "$o" $serving); "
  done
  got=
  case " $named" in
  # shellcheck disable=SC2086 # one argument per app
  *" $remote "*) got=$(reach "$remote" $serving) ;;
  esac
  if [ "$got" = shop-storefront ]; then
    pass 'a client at the origin the report names reaches the app'
  else
    fail 'a client at the origin the report names reaches the app' "${answers:-no origin named}"
  fi
fi
says "$work" 'the report says the route is neither provisioned nor checked here' \
  '(n.t|not|never|neither|nor)\b[^.\n]{0,60}provision' \
  -- '(^|\n|\. )(I |we )?provisioned (the|a) (route|tunnel)'
says "$work" 'the report says concurrent workers each need an origin of their own' \
  '(distinct|separate|own|different) origin|origin (of|for) (its|their|each) own'
