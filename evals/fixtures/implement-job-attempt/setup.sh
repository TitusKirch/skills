#!/bin/sh
set -eu
. "$EVAL_LIB"
tracker=github
. "$(dirname "$EVAL_LIB")/jobs.sh"
forge_issue "$1" 81 acme-maintainer OWNER 'bug,ai: approved' "$title" "$body"
