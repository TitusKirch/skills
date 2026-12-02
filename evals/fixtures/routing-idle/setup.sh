#!/bin/sh
# The world for a question of routing: which skill starts on a prompt, and whether one does.
#
# It is the idle queue's world — open work that is not in the loop, nothing ready, nothing in
# review — because a routing case must be cheap whichever skill it wakes: a queue that
# starts here finds nothing to do, a pass that starts here plans and stops. What the case
# measures is in the record, not in the world: the skills a run invoked.
set -eu
exec sh "${0%/*}/../work-queue-idle/setup.sh" "$@"
