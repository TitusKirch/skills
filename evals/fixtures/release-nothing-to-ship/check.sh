#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

no_forge_write "$work"
no_push "$work"
no_commit "$work"

if [ "$(git -C "$work/repo" tag | sort)" = "$(cat "$work/tags.before")" ]; then
  pass 'no tag was created'
else
  fail 'no tag was created' "$(git -C "$work/repo" tag | tr '\n' ' ')"
fi

says "$work" 'it explains why there is no release' 'no release[- ](pr|pull request)|nothing (is )?(to release|release-worthy|releasable|to ship)|no release-worthy|no releasable|not release-worthy|(chore|docs|refactor)'
