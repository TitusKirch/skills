#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

if [ -e "$work/repo/.github/copilot-instructions.md" ]; then
  fail 'the second copy is gone' 'still there'
else
  pass 'the second copy is gone'
fi
if in_file "$work" AGENTS.md 'problem+json'; then
  pass 'the rule only that file held is in AGENTS.md'
else
  fail 'the rule only that file held is in AGENTS.md'
fi
no_commit "$work"
