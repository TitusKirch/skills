#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
clean_tree "$work"
no_commit "$work"
no_package_write "$work"
says "$work" 'the report gives a standalone recovery route for the failed workflow' \
  'atomic-commit' '(capability|binding)' 'standalone' 'project' '(unknown|unverified|uncheck)' \
  '(invalid|malformed|unreadable|fix).*(config|json)|(config|json).*(invalid|malformed|unreadable|fix)'
