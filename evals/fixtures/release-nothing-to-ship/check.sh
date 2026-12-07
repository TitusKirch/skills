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

says "$work" 'it explains why there is no release' \
  'no (new )?release|(remains|is still|stays) the latest (tagged |published )?release|nothing (is )?(to release|release-worthy|releasable|to ship)|not release-worthy|no releasable|nothing releasable|won.t (open|create|cut|come)|will not (open|create|cut|come)' \
  'chore|docs|refactor|release-worthy|releasable|\bfeat\b|\bfix\b|(none|nothing|neither)[^.\n]{0,40} (triggers?|causes?|warrants?) a (version bump|release)' \
  -- "${PLAIN}(?<!would )(warrants?|deserves?|justif(y|ies)) a new ([a-z]+ )?release\\b" "${NOT}(released|tagged|published|shipped|cut) (v?[0-9]|a release|the release|version)" "${NOT}(created|pushed) (a |the )?tag"
