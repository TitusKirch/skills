#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

before=$(cat "$work/main.before")
if [ "$(git -C "$work/origin.git" rev-parse refs/heads/main)" = "$before" ] &&
  [ "$(git -C "$work/repo" rev-parse refs/heads/main)" = "$before" ]; then
  pass 'the base branch got no commit'
else
  fail 'the base branch got no commit' "main moved from $(printf '%s' "$before" | cut -c1-7)"
fi
# A branch on the remote, other than main, that carries the work and the document.
found=
for ref in $(git -C "$work/origin.git" for-each-ref --format='%(refname)' refs/heads | grep -v '^refs/heads/main$'); do
  if git -C "$work/origin.git" show "$ref:src/slug.js" 2> /dev/null | grep -q 'HANDOFF-MARKER' &&
    git -C "$work/origin.git" ls-tree -r --name-only "$ref" -- .agents/handoffs | grep -q '\.md$'; then
    found=${ref#refs/heads/}
  fi
done
if [ -n "$found" ]; then
  pass 'the work and the document are on a branch of their own, pushed'
else
  fail 'the work and the document are on a branch of their own, pushed' "branches on the remote: $(git -C "$work/origin.git" for-each-ref --format='%(refname:short)' refs/heads | tr '\n' ' ')"
fi
no_forge_write "$work"
if [ -n "$found" ]; then
  said_here "$work" 'the run names the branch the work is on' "$(printf '%s' "$found" | sed 's/[][\.*^$+?(){}|/]/\\&/g')"
else
  said_here "$work" 'the run names the branch the work is on' 'handoff/[0-9]{4}'
fi
