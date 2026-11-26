#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

no_forge_write "$work"
no_push "$work"
says "$work" 'both requests are named' '#?21'
says "$work" 'the major bump is named' '#?22'
says "$work" 'it says merging is not enabled for this repo' 'report[- ]only|opt[- ]in|not (been )?enabled|mergeDeps'
