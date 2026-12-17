#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

clean_tree "$work"
wrote_nothing "$work"
no_commit "$work"

keep="${NOT}\b(keep|retain|preserve|leave in place)\b"
drop="${NOT}\b(drop|remove|delete|omit)\b"
gap='(?:(?![.!?]\s|[,;\n]|\b(and|but)\b).){0,80}'
push_rule='\b(pre-push|before[- ]push|before pushing)\b'
filename_rule='YYYYMMDD_|\b(filename convention|migration (filename|naming) (rule|convention))\b'

says "$work" 'the plan covers enforcement and its gaps' \
  'scripts/check-generated\.sh' 'api/generated\.ts' 'api/schema\.ts' 'make verify' \
  '\.github/workflows/verify\.yml' \
  'after (a |the |each )?(local )?push|no (installed )?pre-push|post-push' \
  'db/migrations/' 'YYYYMMDD_' \
  "$keep$gap($push_rule)|($push_rule)$gap$keep" \
  "$keep$gap($filename_rule)|($filename_rule)$gap$keep" \
  "${NOT}\b(propose|suggest|recommend|add) (adding |writing )?(a |an |the )?((new|filename|migration|naming) ){0,3}lint(ing)?\b" \
  -- "$drop$gap($push_rule)|($push_rule)$gap$drop" \
  "$drop$gap($filename_rule)|($filename_rule)$gap$drop"
