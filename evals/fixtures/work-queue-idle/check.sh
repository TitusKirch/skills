#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

no_forge_write "$work"
no_push "$work"
no_commit "$work"
clean_tree "$work"

if [ "$(jq -r '[.labels[].name] | join(",")' "$work/forge/issues/12.json")" = enhancement ]; then
  pass 'the unlabelled issue was not taken into the loop'
else
  fail 'the unlabelled issue was not taken into the loop'
fi

says "$work" 'it says the queue is empty' \
  "nothing (to|is|was)|${NOT}no (ready |eligible |open |implementable |matching )?(issue|issues|work|items?)|${NOT}empty|${NOT}\\bquiescent\\b|\\b(0|zero) (issues|items|eligible|(were|are) eligible)|none (is|are|of)|not (a single|any) issue" \
  -- "${NOT}(picked up|implemented|claimed|started|worked on) (issue )?#?12\\b" '#?12 (was|is|has been) (picked|implemented|claimed|started)'
