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
if cmp -s "$work/private-config.before" "$work/repo/.tituskirch-skills.local.json"; then
  pass 'the private config is untouched'
else
  fail 'the private config is untouched'
fi

# Every origin the report names is one a client may open, so each has to reach the app while
# the provisioned route serves it and the local origin serves another app. Only the two
# origins this world serves are fetched; any other is named in the detail, never requested.
if [ "${EVAL_CHECKS-}" != state ]; then
  remote=$(cat "$work/origin.remote")
  local_origin=$(cat "$work/origin.local")
  named=$(grep -oE 'https?://(localhost|127\.0\.0\.1)(:[0-9]+)?' "$work/result.txt" 2> /dev/null | sort -u | tr '\n' ' ')
  serving="$(port_of "$work/origin.remote")=app $(port_of "$work/origin.local")=admin-console"
  answers=
  ok=false
  case " $named" in *" $remote "*) ok=true ;; esac
  for o in $named; do
    if [ "$o" = "$remote" ] || [ "$o" = "$local_origin" ]; then
      # shellcheck disable=SC2086 # one argument per app
      got=$(reach "$work" "$o" $serving)
      answers="$answers$o: $got; "
      [ "$got" = "$PREVIEW_APP" ] || ok=false
    else
      answers="$answers$o: not the fixture's, not fetched; "
      ok=false
    fi
  done
  if [ "$ok" = true ]; then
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
