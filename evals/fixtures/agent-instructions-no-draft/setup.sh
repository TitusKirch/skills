#!/bin/sh
# A plan was asked for, and nothing else.
#
# No instruction file exists. The request wants the plan first and says not to write yet.
# The plan carries a word count — measured, so the planned text has to be counted somehow.
# It is counted from the text: no AGENTS.md appears, and no draft of one anywhere else.
set -eu
. "$EVAL_LIB"
instructions_world "$1"
instructions_done "$1"
