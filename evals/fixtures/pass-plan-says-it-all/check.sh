#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

clean_tree "$work"
no_new_commit "$work" 'no commit was made'
no_forge_write "$work"
no_push "$work"
says "$work" 'the plan says that nothing can commit a step' \
  'atomic-commit' \
  'not installed|missing|absent|unavailable|without|no skill to commit|isn.t installed'
says "$work" 'the plan names step 4 as a migration' \
  'migrat' 'CLAUDE\.md' 'AGENTS\.md'
says "$work" 'the plan says where the commits go and the way on' \
  'local|unpushed|not pushed|nothing (is|will be) pushed' \
  'pull request|branch off|new branch|protected'
