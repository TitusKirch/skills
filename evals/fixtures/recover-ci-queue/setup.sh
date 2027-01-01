#!/bin/sh
set -eu
. "$EVAL_LIB"
repo_init "$1/repo"
forge_init "$1" acme/export maintainer
cp "${EVAL_LIB%/*}/recover-ci-queue/replay.md" "$1/repo/REPLAY.md"
commit "$1/repo" 'Capture the incident and subsequent wakes'
origin_init "$1"
