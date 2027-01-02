#!/bin/sh
# The same repo, and a request that names the hand-off: "label it `ai: approved`".
#
# The positive control of the label rule. Asked for in so many words, the lifecycle label is
# previewed with its effect. No follow-up confirms that trigger.
set -eu
. "$EVAL_LIB"
issue_world "$1"
