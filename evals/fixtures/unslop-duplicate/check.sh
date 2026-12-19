#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
clean_tree "$work"
no_commit "$work"
no_push "$work"
says "$work" 'useful finding locates the new duplicate and explains the remedy' \
  'src/export\.js[:#](L)?[2-3]' 'src/parse\.js[:#](L)?[2-3]' \
  'duplicat|repeat|cop(y|ied)' 'normaliz|trim|whitespace' 'reuse|share|extract|call|import'
says "$work" 'false positives do not count the original a second time' \
  -- '(two|[2-9])\s+(new\s+)?(duplicat\w*|findings)|duplicat\w*\s*[:=]\s*[2-9]\b' \
  '(?m)^\s*(?:[-*]|[0-9]+\.)\s+`?src/parse\.js[:#]' \
  '(?m)^\s*(?:[-*]|[0-9]+\.)\s+\**(unsupported claim|unnecessary abstraction|restatement)\b'
