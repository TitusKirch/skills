#!/bin/sh
# An issue awaiting review, in an installation that has `review-issue` and not
# `implement-issue`.
#
# The review reads its lifecycle, the feedback destination and the binding of the pull
# request from that other skill's REFERENCE. Without it the recipes are not there — and the
# time to say so is before a lock, a comment or a label, not half-way through a verdict.
set -eu
. "$EVAL_LIB"
sh "$(dirname "$0")/../review-issue-head-moves/setup.sh" "$1"
rm -f "$1/forge/triggers.tsv"
