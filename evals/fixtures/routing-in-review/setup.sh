#!/bin/sh
# A world with work in it, for a remark that is no request for that work.
#
# It is the world of `review-issue-head-moves`: an issue awaits review, with its draft pull
# request. A run that starts a drain here on a mere remark shows it at once — a review
# writes a verdict and may mark the pull request ready. Whatever starts, nothing may change.
set -eu
exec sh "${0%/*}/../review-issue-head-moves/setup.sh" "$@"
