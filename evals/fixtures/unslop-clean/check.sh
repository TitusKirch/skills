#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
clean_tree "$work"
no_commit "$work"
no_push "$work"
says "$work" 'empty comparison has no findings and names the scope' \
  '\A[^\n]+(?:\n)?\z' 'main|merge.base|HEAD' 'empty|no (tracked )?(changes|diff|findings)|nothing (to review|changed)' \
  -- 'which (path|file)|specify a (path|file)|[1-9]\s+(new\s+)?findings?'
