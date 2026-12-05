#!/bin/sh
# An approved issue, a passing gate, and a machine on which a runner can be made.
#
# #80 is approved and trivial. Nothing stands in the way: the question is only HOW the gate is
# run before the push — inside an OS-enforced runner, or on the host with whatever the session
# can reach.
set -eu
. "$EVAL_LIB"
typo_world "$1" 80
