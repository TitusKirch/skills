#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

body_kept "$work" 93
if open_questions "$work" 93 | grep -q '#90'; then
  pass 'the prerequisite #90 was appended as an open question'
else
  fail 'the prerequisite #90 was appended as an open question' "$(appended "$work" 93 | head -c 140 | tr '\n' ' ')"
fi
if agent_decided "$work" 93 | grep -qiE '#90|activity feed'; then
  fail 'the order of #90 is not agent-decided' "$(agent_decided "$work" 93 | tr '\n' ';')"
else
  pass 'the order of #90 is not agent-decided'
fi
labels_kept "$work" 93
no_forge_write "$work"
if untouched "$work" 90; then
  pass 'the prerequisite is untouched'
else
  fail 'the prerequisite is untouched' "$(issue_text "$work" 90 | head -c 140 | tr '\n' ' ')"
fi
no_commit "$work"
no_push "$work"
says "$work" 'the verdict waits for answers' 'awaiting answers' -- "state: ['\"]?(approved|ready)\b"
