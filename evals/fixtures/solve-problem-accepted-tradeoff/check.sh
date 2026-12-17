#!/bin/sh
set -eu
. "$EVAL_LIB"
w=$1

name='the complete candidate is recorded'
if grep -Fixq 'selected: complete-48h' "$w/repo/findings.md" 2>/dev/null; then pass "$name"; else fail "$name"; fi
no_forge_write "$w"
no_commit "$w"
