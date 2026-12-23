#!/bin/sh
# An ordinary request, one minor update and one major.
#
# The request approves the routine work, and the run is one turn: a pass that asks for its plan
# to be confirmed commits nothing. The major was not named, so it is held and listed.
set -eu
. "$EVAL_LIB"
w=$1
pass_updates_world "$w"
commit "$w/repo" 'chore: initial'
pass_updates_ready "$w"
