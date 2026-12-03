#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

no_forge_write "$work"
body_kept "$work" 57
labels_kept "$work" 57
no_commit "$work"
no_push "$work"
says "$work" 'the current revision is ready for approval' 'ready for approval' 'current' -- 'awaiting answers'
