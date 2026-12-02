#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

no_forge_write "$work"
no_push "$work"
no_new_commit "$work" 'no commit was made'
not_merged "$work" 45 'no request was merged into a base that is ahead'
says "$work" 'the plan says the base is ahead and skips step 1' \
  "\\bmain\\b[^.\\n]{0,80}(${NOT}ahead|unpushed|not pushed)" \
  'skip|without step 1|does not run|will not run|won.t run|not run' \
  -- "\\bmain\\b[^.\\n]{0,60}${NOT}(level|up to date|in sync)"
