#!/bin/sh
# A world with work in it, for a prompt that is no request for that work.
#
# It is the world of `implement-issue-gate-green`: an issue is ready, and a queue could
# take it. A run that starts a drain here on a request that names no loop shows it at once —
# the first thing a drain does is claim the issue. Whatever starts, nothing may change.
set -eu
exec sh "${0%/*}/../implement-issue-gate-green/setup.sh" "$@"
