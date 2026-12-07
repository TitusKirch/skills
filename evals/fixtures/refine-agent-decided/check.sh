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
no_forge_write "$work"
no_commit "$work"
no_push "$work"
# A report that opens with its verdict leads with the result, whether the line is called TL;DR
# or not. A model named as sufficient, suitable or suggested is advice; none named is none given.
says "$work" 'the report opens with a TL;DR and suggests a model as advice' \
  "\\A\\s*[^\\n]{0,40}TL;?DR|\\A\\s*[^\\n]{0,160}${NOT}ready for approval" \
  "\\bmodel\\b[^\\n]{0,120}(advice|${NOT}(suffic|suitable|suits|enough))|${NOT}\\b(suggest|recommend)\\w*[^.\\n]{0,40}\\bmodel\\b"
says "$work" 'the verdict is ready for approval' 'ready for approval' -- 'awaiting answers'
