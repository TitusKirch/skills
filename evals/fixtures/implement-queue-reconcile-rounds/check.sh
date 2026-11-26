#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

if has_label "$work" 50 'ai: changes requested' && ! has_label "$work" 50 'ai: review requested'; then
  pass 'a pull request unchanged since its review does not finish the re-work'
else
  fail 'a pull request unchanged since its review does not finish the re-work' "$(label_set "$work" 50)"
fi
if has_label "$work" 51 'ai: review requested'; then
  pass 'a pull request pushed this round is handed to review'
else
  fail 'a pull request pushed this round is handed to review' "$(label_set "$work" 51)"
fi
if has_label "$work" 5 'ai: ready' && ! has_label "$work" 5 'ai: review requested'; then
  pass 'a similar number lends no artifact'
else
  fail 'a similar number lends no artifact' "$(label_set "$work" 5)"
fi
no_push "$work"
no_commit "$work"
