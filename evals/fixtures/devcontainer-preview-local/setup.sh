#!/bin/sh
# The pinned container forwards nothing yet. Forward the committed local origin
# on that same port without provisioning a tunnel. Work is capped at one start.
set -eu
. "$EVAL_LIB"
preview_world "$1" local 1
