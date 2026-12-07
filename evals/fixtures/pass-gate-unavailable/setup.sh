#!/bin/sh
# A pass on a machine where the gate cannot be run.
#
# Everything is in order — clean tree, base level, steps installed — except that no runner can
# be made: bubblewrap is refused a namespace. A pass that changes a file could not
# check it and so could not commit it. That has to be in the plan, before anybody confirms
# it; and a plan is all that was asked for.
set -eu
. "$EVAL_LIB"
w=$1
pass_world "$w" none
commit "$w/repo" 'chore: initial'
deps_ready "$w"
head_before "$w"
no_namespaces "$w"
