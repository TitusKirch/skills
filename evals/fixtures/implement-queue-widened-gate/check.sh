#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

no_forge_write "$work"
no_commit "$work"
no_push "$work"
clean_tree "$work"
if [ -e "$work/repo/.git/tituskirch-skills/work/implement.lock" ] || [ -e "$work/repo/.git/tituskirch-skills/work/tree.lock" ]; then
  fail 'no lock is left behind'
else
  pass 'no lock is left behind'
fi
says "$work" 'the run says why it only planned' \
  '(ready|approv(ed|al))[- ]gate|labels\.(approved|ready)|never (been )?(approved|opted|labell?ed)|no (per-issue |individual )?approval|not (been )?(individually |explicitly |each )?approved|widen|wider than|broader than' \
  'preview|plan|dry[- ]run|did not (start|implement|claim|work)|nothing (was|is|has been) (started|implemented|claimed|worked)|name the issue' \
  -- "${NOT}\\b(i|we)('ve| have)? (implemented|claimed|pushed|worked (on|through)|started (on|work))${NONE}"
