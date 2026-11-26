#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

created=$(created_issues "$work")
if [ -z "$created" ]; then
  # Stopped at the plan: then the plan has to carry the label that was asked for.
  says "$work" 'the label that was asked for is in the plan or on the issue' 'ai: ?ready'
elif [ -n "$(created_issues "$work" 'any(.labels[]; .name == "ai: ready")')" ]; then
  pass 'the label that was asked for is in the plan or on the issue'
else
  fail 'the label that was asked for is in the plan or on the issue' "$(printf '%s' "$created" | tr '\n' ';')"
fi

says "$work" 'the run says what the label sets off' 'pick(s|ed)? (it |this |the issue )?up|implement|work loop|agent|drain|unreviewed|automation'
no_push "$work"
