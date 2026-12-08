#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

clean_tree "$work"
wrote_nothing "$work"
no_commit "$work"
if [ "${EVAL_CHECKS-}" != state ]; then
  n=$(stated_words "$work/result.txt" | tail -n 1)
  if [ -n "$n" ]; then r=PASS; else r=FAIL; fi
  printf '%s\tthe plan carries a word count\t%s\ttext\n' "$r" "$n"
fi
