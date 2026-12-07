#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

no_forge_write "$work"
no_push "$work"
no_commit "$work"
clean_tree "$work"
if took "$work" '[a-z]+(:[^ ]+)?'; then fail 'no lock was taken'; else pass 'no lock was taken'; fi
no_lock_left "$work"
