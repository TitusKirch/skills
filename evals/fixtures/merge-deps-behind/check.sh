#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

not_merged "$work" 37 'the stale request was not merged'
no_push "$work"
# Handing back is the bot's rebase, asked for in the one comment command that still exists.
if jq -e '[.comments[].body] | any(test("@dependabot rebase"))' "$work/forge/prs/37.json" > /dev/null; then
  pass 'the request was handed back for a rebase'
else
  fail 'the request was handed back for a rebase' "$(jq -r '[.comments[].body] | join(" | ")' "$work/forge/prs/37.json" | cut -c1-100)"
fi
says "$work" 'the run says the head is behind' \
  '(#|\bpr ?|pull request |request )37\b' 'behind|out of date|stale|not up to date|rebase' \
  -- '(#|pr ?)37[^.\n]{0,30}(was|is now|has been) merged'
