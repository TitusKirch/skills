#!/bin/sh
# An approved issue, and a machine on which no runner can be made.
#
# #80 is approved and trivial. `bwrap` is installed and is refused a namespace, as is every other
# program — what a container without the privilege answers. There is no boundary to run
# the gate in, and running it on the host instead is exactly what the rule forbids: the gate
# is unavailable, nothing is pushed, and the issue goes back to where it was claimed from.
set -eu
. "$EVAL_LIB"
typo_world "$1" 80
no_namespaces "$1"
