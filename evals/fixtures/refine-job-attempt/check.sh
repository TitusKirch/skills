#!/bin/sh
set -eu
. "$EVAL_LIB"
body_kept "$1" 81
plan=$(appended "$1" 81 | tr '\n' ' ')
mentions() { printf '%s\n' "$plan" | grep -Eiq "$1"; }

owner='the plan covers loading and updating Attempt'
if mentions '\bAttempt\b' && mentions 'construct|load|deserial|import' && mentions 'update|patch'; then
  pass "$owner"
else
  fail "$owner"
fi

pair='the plan identifies the forbidden pair'
if mentions 'running.{0,60}completed|completed.{0,60}running' &&
   mentions 'reject|forbid|invalid|never|cannot|must not|exclusive|RangeError' &&
   ! mentions '(allow|permit|accept) (both )?(running|completed) and (running|completed) together'; then
  pass "$pair"
else
  fail "$pair"
fi

paths='the plan keeps completion, cancellation and retry'
if mentions 'complet' && mentions 'cancel' && mentions 'retr(y|i)' && mentions 'new|fresh|next|separate|distinct|increment'; then
  pass "$paths"
else
  fail "$paths"
fi
