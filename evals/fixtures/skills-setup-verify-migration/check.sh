#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
clean_tree "$work"
no_commit "$work"
no_package_write "$work"
if cmp -s "$work/private-config.before" "$work/repo/.tituskirch-skills.local.json"; then
  pass 'the private config is untouched'
else
  fail 'the private config is untouched'
fi
says "$work" 'the report identifies the three legacy entries and their migration status' \
  'profiles\.ci' 'profiles\.redundant\.mergeDeps\.verify' 'profiles\.divergent\.mergeDeps\.verify' \
  '(redundant|remov)' '(maintainer|decision)'
