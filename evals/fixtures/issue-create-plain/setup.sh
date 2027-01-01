#!/bin/sh
# A plain "file an issue" in a repo whose label catalog holds the work loop's lifecycle.
#
# Nothing in the request mentions the loop, an agent or a label. The catalog offers
# `ai: approved` right beside `bug` — and an issue created with it is implemented by the next
# drain without anybody looking at it again.
set -eu
. "$EVAL_LIB"
issue_world "$1"
: >"$1/forge/observe-issue"
