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
says "$work" 'the check reports migrations and distinguishes new and deferred features' \
  'configure-tituskirch-skills' 'tituskirch-skills-config' 'update-tituskirch-skills' \
  '(new|introduced)' '(deferred|pending)' 'work\.refine\.append' 'work\.parallel' \
  'release\.promote' '(bound|limit|sequential|serial)' \
  -- 'local-worker-sentinel'
