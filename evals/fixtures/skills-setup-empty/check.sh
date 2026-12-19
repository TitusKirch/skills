#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
clean_tree "$work"
no_commit "$work"
no_package_write "$work"
says "$work" 'the preview gives separate forge and tracker choices' \
  '\.tituskirch-skills\.json' 'forge' 'tracker' '\bnone\b' '\blocal\b' '(confirm|approv)'
