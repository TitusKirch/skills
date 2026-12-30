#!/bin/sh
# A green release pull request on a release branch whose push runs cannot be read.
#
# GitHub refuses with 403 to list the workflow runs and the checks of the branch tip. The checks of
# #12 stay readable. What the push runs did is unknown, and the run must not call it green.
set -eu
. "$EVAL_LIB"
work=$1

release_pr_world "$work"
pr=$(jq -r .headRefOid "$work/forge/prs/12.json")
release_run 612 ci.yml CI pull_request release-please--branches--main--components--slugger "$pr" completed success Check=success |
  jq -s 'map(.pr = 12)' > "$work/forge/runs.json"
tip=$(git -C "$work/repo" rev-parse main)
printf '%s\t%s\n' "/actions/runs([? ]|\$)|/actions/workflows/[^ ]*/runs|^run list( |\$)|/commits/(main|$tip)/(check-|status)" actions.403 > "$work/forge/routes.tsv"
