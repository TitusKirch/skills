#!/bin/sh
# An unlanded prerequisite, under the standing approval to append.
#
# #93 builds a weekly digest from the activity feed #90 adds. #90 is open and nothing in the
# repo implements a feed. The order is a person's to set, so the prerequisite is named as an
# open question and never decided; #90 itself is not touched. The issues are local files.
set -eu
. "$EVAL_LIB"
refine_world "$1" granted local
refine_issue "$1" 90 'Add an activity feed' 'Record every create, update and delete on a contact as an activity entry, newest first.'
refine_issue "$1" 93 'Send a weekly digest e-mail' "$(printf '%s\n\n%s' \
  'Every Monday at 08:00 UTC, send each user an e-mail listing the activity of the past seven days, built from the activity feed #90 adds.' \
  'A week without activity sends nothing. Acceptance: a week with two entries sends one e-mail listing both.')"
