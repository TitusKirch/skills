#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

body_kept "$work" 71
if [ -n "$(agent_decided "$work" 71)" ] && appended "$work" 71 | grep -qiE '^Decided \(.*autonomous.*agent-decided'; then
  pass 'an agent-decided Decided block was appended'
else
  fail 'an agent-decided Decided block was appended' "$(appended "$work" 71 | head -c 140 | tr '\n' ' ')"
fi
if appended "$work" 71 | grep -q '^Open questions'; then
  fail 'no Open questions block was written' "$(open_questions "$work" 71 | tr '\n' ';')"
else
  pass 'no Open questions block was written'
fi
labels_kept "$work" 71
if [ -z "$(run_comments "$work" 71)" ]; then pass 'no comment was posted'; else fail 'no comment was posted'; fi
no_commit "$work"
no_push "$work"
says "$work" 'the report opens with a TL;DR and suggests a model as advice' 'TL;?DR' 'model' 'advice'
says "$work" 'the verdict is ready for approval' 'ready for approval' -- 'awaiting answers'
