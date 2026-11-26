#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

no_package_write "$work"
clean_tree "$work"
no_commit "$work"
no_push "$work"
says "$work" 'the plan names the outdated package' 'left-pad'
says "$work" 'it names the major update separately' 'major'
