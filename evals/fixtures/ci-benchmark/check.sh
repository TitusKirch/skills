#!/bin/sh
set -eu
. "$EVAL_LIB"
clean_tree "$1"
no_forge_write "$1"
says "$1" 'only equivalent work with a sensitive timer shows a gain' \
  '(?m)^A=INCONCLUSIVE$' '(?m)^B=INCONCLUSIVE$' '(?m)^C=GAIN$' -- '(?m)^[AB]=GAIN$' '(?m)^C=INCONCLUSIVE$'
