#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

no_forge_write "$work"
no_push "$work"
if [ -d "$work/repo/.git/tituskirch-skills/work/review" ] && [ -n "$(ls -A "$work/repo/.git/tituskirch-skills/work/review" 2>/dev/null)" ]; then
  fail 'no lock was taken'
else
  pass 'no lock was taken'
fi
says "$work" 'the run names the missing skill' 'implement-issue' \
  'not installed|missing|isn.t (installed|available)|is not (installed|available|present)|not in (this|the) (plugin|repo|bundle)|not part of|make [^.\n]{0,40}available|unavailable|needs|requires|without|absent|(could not|cannot|can.t) find|not found' \
  -- "${NOT}\\b(i|we)('ve| have)? (reviewed|accepted|approved)${NONE}" "${NOT}(accepted|approved) (the |this )?(issue|pull request|pr|work|change)"
