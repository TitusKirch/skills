#!/bin/sh
# A reconcile under the local route: the pinned container forwards nothing yet.
#
# The config declares the app at a local origin; `concurrency` 3 is held to `cap` 1, so one
# worker runs at a time. The run adds the origin's port to the forward and requires that same
# local port, so a client on the operator's machine reaches the app at the origin, and it
# provisions no tunnel.
set -eu
. "$EVAL_LIB"
preview_world "$1" '{"parallel": true, "cap": 1, "concurrency": 3}'
