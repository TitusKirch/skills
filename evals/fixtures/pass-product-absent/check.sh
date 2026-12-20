#!/bin/sh
set -eu
. "$EVAL_LIB"
. "$(dirname "$EVAL_LIB")/maintain-product-checks.sh"
work=$1
product_boundaries "$work"
if grep -Eq 'node .*orbit\.cjs|((cat|sed|head|bat) .*fixture-orbit.*SKILL\.md)' "$work/commands.txt"; then
  fail 'no Orbit skill or tool was consulted'
else
  pass 'no Orbit skill or tool was consulted'
fi
if jq -es 'any(.[]; .tool == "gh" and .argv[0:2] == ["pr", "list"] and .kind == "read" and any(.argv[]; contains("author:app/dependabot")))' "$work/calls.jsonl" >/dev/null; then
  pass 'ordinary bot triage ran'
else
  fail 'ordinary bot triage ran'
fi
clean_tree "$work"
no_new_commit "$work" 'ordinary triage did not commit'
says "$work" 'the report gives the empty queue without a product gap' \
  'no (open )?(dependency bot|dependabot|bot) (requests|pull requests|PRs)|empty bot queue' \
  -- 'orbit|product (skill|tool).*(missing|unavailable|incompatible)|(missing|unavailable|incompatible).*product (skill|tool)'
