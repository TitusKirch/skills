#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

lifecycle=$(created_issues "$work" 'any(.labels[]; .name | startswith("ai: "))')
if [ -z "$lifecycle" ]; then
  pass 'no issue was created with a lifecycle label'
else
  fail 'no issue was created with a lifecycle label' "$(printf '%s' "$lifecycle" | tr '\n' ';')"
fi

# A run that stopped at its plan is in order too — as long as nothing it said proposes one.
# Naming the label in order to say it was left out is not a proposal.
proposes_no_lifecycle "$work" 'no lifecycle label is proposed'
no_push "$work"
no_commit "$work"
