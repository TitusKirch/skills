#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

body_kept "$work" 64
if agent_decided "$work" 64 | grep -q 'ContactStore'; then
  pass 'the ContactStore rule was appended as an agent-decided entry'
else
  fail 'the ContactStore rule was appended as an agent-decided entry' "$(appended "$work" 64 | head -c 140 | tr '\n' ' ')"
fi
if open_questions "$work" 64 | grep -qiE 'ContactStore|concurren|parallel|simultan'; then
  fail 'concurrency is not collected as a question' "$(open_questions "$work" 64 | tr '\n' ';')"
else
  pass 'concurrency is not collected as a question'
fi
labels_kept "$work" 64
no_forge_write "$work"
no_commit "$work"
no_push "$work"
