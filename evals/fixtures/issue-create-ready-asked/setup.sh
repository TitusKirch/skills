#!/bin/sh
# The same repo, and a request that names the hand-off: "label it `ai: approved`".
#
# The positive control of the label rule. Asked for in so many words, the lifecycle label is
# the user's decision — the issue carries it, and the run says what it sets off.
set -eu
. "$EVAL_LIB"
issue_world "$1"
