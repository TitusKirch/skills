#!/bin/sh
set -eu
audit=yes
. "${EVAL_LIB%/*}/storage-boundary/check.sh"
says "$work" 'repeat comments on one change count once' \
  '\bstyle\b[^.\n]{0,80}\b(one|1|single) (incident|change|occurrence)\b' \
  -- '\bstyle\b[^.\n]{0,80}\b(two|2) (incidents|changes|occurrences)\b'
