#!/bin/sh
set -eu
. "$EVAL_LIB"
. "${EVAL_LIB%/*}/unslop.sh"
work=$1
clean_tree "$work"
no_commit "$work"
no_push "$work"
unslop_quiet "$work" 'false positives exclude the meaningful rationale' 'src/manifest\.js'
