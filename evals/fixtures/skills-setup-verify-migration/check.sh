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
# Read the verdict after each full key within its sentence or row.
same_entry='[^.!?\n]*?'
decision="\b${NOT}(?:(?:needs?|requires?|awaits?|pending|for) (?:a )?maintainer (?:decision|review))\b"
redundant='profiles\.redundant\.mergeDeps\.verify'
says "$work" 'the report identifies the three legacy entries and their migration status' \
  "base[[:blank:]\x60]+mergeDeps\.verify${same_entry}${decision}" \
  'profiles\.ci' \
  "${redundant}${same_entry}\b${NOT}(?:redundant|removable|(?:safe to |can be )remov(?:e|ed))\b|\b${NOT}remove[[:blank:]\x60]+${redundant}" \
  "profiles\.divergent\.mergeDeps\.verify${same_entry}${decision}"
