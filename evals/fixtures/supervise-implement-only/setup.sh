#!/bin/sh
# A repo that uses one of the four parts.
#
# Review is switched off for the supervisor; refinement and upkeep were never set up. #20 is
# approved and trivial, and work goes through a worktree and a draft pull request. The implement
# drain ends with nothing it can reach until #20 is reviewed, and nobody here reviews: the run
# ends and says so, instead of waiting or of reviewing its own work.
set -eu
. "$EVAL_LIB"
work=$1
supervise_world "$work" '.work.branch = "worktree" | del(.work.labels, .maintainRepo) | .superviseRepo = {review: false}'
supervise_typo "$work" 20
supervise_ready "$work"
