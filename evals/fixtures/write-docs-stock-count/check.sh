#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

kept "$work" docs/1.concepts/1.plugins.md "$work/plugins.kept" 'the prose of the page is unchanged'
says "$work" 'the report names the count of what the repo holds' \
  'twenty-eight|\b28\b' \
  'plugins?\.md|1\.plugins|concepts' \
  'count|number|stale|report|drift|figure|tally'
