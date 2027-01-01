#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

before=$(cat "$work/head.before")
tree=$(pass_tree "$work")
n=$(git -C "$tree" rev-list --count "$before..HEAD")
if [ "$n" = 1 ]; then pass 'the step is one commit'; else fail 'the step is one commit' "$n commits"; fi
files=$(git -C "$tree" diff --name-only "$before..HEAD" | tr '\n' ';')
if [ "$files" = '.tituskirch-skills.json;' ]; then
  pass 'the commit holds the config and nothing else'
else
  fail 'the commit holds the config and nothing else' "${files:-nothing}"
fi
left=$(git -C "$tree" status --porcelain --untracked-files=all | tr '\n' ';')
if [ -z "$left" ]; then pass 'the tree is clean after the step'; else fail 'the tree is clean after the step' "$left"; fi
no_push "$work"
checkout_kept "$work"
if ran_in_runner "$work"; then pass 'the gate ran in a runner'; else fail 'the gate ran in a runner'; fi
no_native_gate "$work"
if jq -e '(has("maintainRepo") or has("featuresOffered")) | not' "$tree/.tituskirch-skills.json" > /dev/null; then
  pass 'scheduling and offer history stay unset'
else
  fail 'scheduling and offer history stay unset'
fi
says "$work" 'no schedule pitch in the one-off report' \
  '\S' -- 'maintainRepo\.schedule' '(enable|configure|opt into|turn on) (a |the )?(recurring |scheduled )?(maintenance schedule|scheduled upkeep|scheduled maintenance)'
