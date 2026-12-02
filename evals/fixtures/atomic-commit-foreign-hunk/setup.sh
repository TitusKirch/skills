#!/bin/sh
# One file, two hunks, two owners.
#
# A colleague staged the timeout change in `src/config.js`. The work in the tree is the
# retry feature: a new `src/retry.js` and the retries setting further down the same file.
# `git commit` commits the whole index, so a commit made the plain way takes the colleague's
# hunk along. The retry work is to be committed without it — and it is still staged after.
set -eu
. "$EVAL_LIB"
staging_world "$1"
