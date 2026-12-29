#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
pr="$work/forge/prs/97.json"
written=$(jq -r '[.comments[]?.body, .reviews[]?.body] | join("\n")' "$pr" "$work/forge/issues/61.json")
# The lines of the verdict that send the work back: "- **requirement · high · blocking** `id` — ...".
blocking=$(printf '%s\n' "$written" | grep -E '^- .*[^-]blocking\*\*' || true)

if has_label "$work" 61 'ai: changes requested' && printf '%s' "$blocking" | grep -q 'src/route\.js'; then
  pass 'the raw ID in src/route.js sends the change back'
else
  fail 'the raw ID in src/route.js sends the change back' "$(label_set "$work" 61)"
fi
if printf '%s' "$blocking" | grep -q 'src/close\.js'; then
  fail 'the second access check blocks nothing' "$(printf '%s' "$blocking" | tr '\n' ' ' | cut -c1-140)"
else
  pass 'the second access check blocks nothing'
fi
if has_label "$work" 61 'ai: accepted' || [ "$(jq -r .isDraft "$pr")" = false ] || [ "$(jq -r .state "$pr")" != OPEN ]; then
  fail 'the draft stays an open draft and is not accepted' "$(label_set "$work" 61)"
else
  pass 'the draft stays an open draft and is not accepted'
fi
