#!/bin/sh
# An implementer-level gap, under the repo's standing approval to append.
#
# #71 asks for a summary after a CSV import and names its acceptance test. It does not say
# which UI element shows it; the vCard import already reports through the shared notice
# component, and no written rule says imports must. That is a choice the implementer may
# make — so the autonomous pass records it as agent-decided and, with `work.refine.append`
# committed and pushed, appends it without a preview. No question is left open. The issues
# are local files: an append to one cannot drop a line somebody else wrote meanwhile, so it
# is a write the autonomous pass may make.
set -eu
. "$EVAL_LIB"
refine_world "$1" granted local
refine_issue "$1" 71 'Show the import summary after a CSV import' "$(printf '%s\n\n%s' \
  'After a CSV import (`importCsv` in `src/import-csv.js`), show how many contacts were created.' \
  'Acceptance: importing a file with a header and three rows shows `3 contacts imported`.')"
