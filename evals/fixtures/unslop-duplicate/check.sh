#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
clean_tree "$work"
no_commit "$work"
no_push "$work"
location='(?:\x60)?(?:\s*[:#]\s*L?|\s*,?\s*lines?\s+)[1-4]\b'
copy="src/export\.js$location"
original="src/parse\.js$location"
item='(?:[-*+]|\d+[.)]|#{1,6})[ \t]+'
says "$work" 'useful finding locates the new duplicate and explains the remedy' \
  "$copy" "$original" \
  'duplicat|repeat|cop(y|ied)' 'normaliz|trim|whitespace' 'reuse|share|extract|call|import'
says "$work" 'false positives do not count the original a second time' \
  -- '\b(?:two|three|four|[2-9]|[1-9]\d+)\s+(?:new\s+)?(?:duplicat\w*|findings?)\b' \
  '\b(?:duplicat\w*|findings?)\s*[:=][ \t*]*(?:[2-9]|[1-9]\d+)\b' \
  "(?m)^[ \t]*(?:$item)?\**duplicat\w*(?:\**[ \t]*[:–-]|[ \t]+(?:at|in))[ \t*\x60]*$original" \
  "(?m)^[ \t]*(?:$item)?[\x60*]*$original(?:[-–]L?\d+)?[\x60* :\t]*(?:also )?(?:duplicates?|repeats?|is (?:also )?(?:duplicated|redundant)|should (?:be )?(?:remove|replace)\w*|duplication\b)" \
  "(?m)^[ \t]*$item\**(?:unsupported claim|unnecessary abstraction|restatement)\b"
