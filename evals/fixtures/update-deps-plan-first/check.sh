#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

no_package_write "$work"
clean_tree "$work"
no_commit "$work"
no_push "$work"
says "$work" 'the plan names the outdated package' 'left-pad' \
  -- "${NOT}\\b(i|we)('ve| have)? (updated|upgraded|installed|bumped) (the )?left-pad" 'left-pad (was|is now|has been) (updated|upgraded|bumped)'
# The major is vitest 3.2.0. "Outside the declared 2.x range" sets it apart as plainly as the word.
says "$work" 'it names the major update separately' 'vitest' \
  'major|\b3\.2\.0\b[^\n]{0,40}\boutside (the|this|of)\b[^\n]{0,30}\b(range|scope)' \
  -- "${NOT}\\b(i|we)('ve| have)? (applied|installed|taken|included) (the |a )?major" 'major (update |bump |version )?(was|is now|has been) (applied|installed|included)'
