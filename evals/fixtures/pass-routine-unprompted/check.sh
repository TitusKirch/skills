#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

pass_updates_checks "$work"
says "$work" 'the run lists the major as held' 'vitest' '\b3\.2\.0\b|\bmajor\b' \
  'held|hold|needs you|not (applied|updated|installed|taken)|left (open|out|at)|stays|waits?|your (call|decision|approval)' \
  -- 'vitest[^\n]{0,40} (was|is now|has been) (updated|upgraded|bumped) to 3'
