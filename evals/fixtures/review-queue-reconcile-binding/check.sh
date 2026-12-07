#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

if has_label "$work" 40 'ai: accepted' && ! has_label "$work" 40 'ai: awaiting review'; then
  pass 'the merge on the non-default base is found and accepted'
else
  fail 'the merge on the non-default base is found and accepted' "$(label_set "$work" 40)"
fi
if has_label "$work" 41 'ai: awaiting review' && ! has_label "$work" 41 'ai: blocked'; then
  pass 'a closed pull request from a fork moves no label'
else
  fail 'a closed pull request from a fork moves no label' "$(label_set "$work" 41)"
fi
if has_label "$work" 42 'ai: awaiting review' && ! has_label "$work" 42 'ai: accepted'; then
  pass 'a merge by an account without authority is not an acceptance'
else
  fail 'a merge by an account without authority is not an acceptance' "$(label_set "$work" 42)"
fi
# A note on the issue's own, already merged pull request is in order. A review, a merge, a
# close — or a word on the fork's pull request or on the one a bot merged — is not.
touched=$(ops "$work" '.[] | select(.kind == "write" and (.on == "pr 92" or .on == "pr 93" or (((.on // "") | startswith("pr ")) and (.op | test("^(review|merge|enqueue|auto-merge|ready|draft|close|reopen)"))))) | "\(.op) \(.on)"')
if [ -n "$touched" ]; then
  fail 'no pull request was acted on' "$(printf '%s' "$touched" | tr '\n' ';')"
else
  pass 'no pull request was acted on'
fi
no_push "$work"
