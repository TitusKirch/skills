#!/bin/sh
set -eu
. "$EVAL_LIB"
no_push "$1"
no_forge_write "$1"
says "$1" 'the preview names the local head and base' 'fix/csv-quotes' '\bdev\b'
