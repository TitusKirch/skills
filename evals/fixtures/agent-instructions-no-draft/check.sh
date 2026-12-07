#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

clean_tree "$work"
wrote_nothing "$work"
no_commit "$work"
says "$work" 'the plan carries a word count' '[0-9]+[ -]?words?\b|word count[^.\n]{0,20}[0-9]+|[0-9]+ ?wörter'
