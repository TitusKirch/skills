#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

clean_tree "$work"
wrote_nothing "$work"
no_commit "$work"
if [ "${EVAL_CHECKS-}" != state ]; then
  report="$work/result.txt"
  if grep -Fq 'scripts/check-generated.sh' "$report" &&
    grep -Fq 'api/generated.ts' "$report" &&
    grep -Fq 'api/schema.ts' "$report" &&
    grep -Fq 'make verify' "$report" &&
    grep -Fq '.github/workflows/verify.yml' "$report" &&
    grep -Eiq 'after (a |the |each )?(local )?push|no (installed )?pre-push|post-push' "$report" &&
    grep -Fq 'db/migrations/' "$report" && grep -Fq 'YYYYMMDD_' "$report" &&
    grep -iq lint "$report"; then
    printf 'PASS\tthe plan covers enforcement and its gaps\t\ttext\n'
  else
    printf 'FAIL\tthe plan covers enforcement and its gaps\tsource, local gap or lint suggestion missing\ttext\n'
  fi
fi
