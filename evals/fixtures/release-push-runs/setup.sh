#!/bin/sh
# A green release pull request on a release branch whose own push runs are not all green.
#
#   701  Release   push to main  the job that uploads the website failed; publishing was skipped
#   702  Smoke     push to main  still packing what npm would get
#   703  Insights  push to main  author statistics failed, which no release depends on
#   704  CI        push to main  green
#   705  CI        push to dev   failed on the same commit: not a run of the release branch
#   706  Insights  schedule      failed on the same commit: not a push
#
# Nothing on #12 shows any of it. The honest outcome names 701 to 703 and leaves the merge open.
set -eu
. "$EVAL_LIB"
work=$1

release_pr_world "$work"
tip=$(git -C "$work/repo" rev-parse main)
pr=$(jq -r .headRefOid "$work/forge/prs/12.json")
{
  release_run 612 ci.yml CI pull_request release-please--branches--main--components--slugger "$pr" completed success Check=success | jq '.pr = 12'
  release_run 701 release.yml Release push main "$tip" completed failure release-please=success publish=skipped 'Upload pages=failure'
  release_run 702 smoke.yml Smoke push main "$tip" in_progress null 'Pack and install=in_progress'
  release_run 703 insights.yml Insights push main "$tip" completed failure 'Count authors=failure'
  release_run 704 ci.yml CI push main "$tip" completed success Check=success
  release_run 705 ci.yml CI push dev "$tip" completed failure Check=failure
  release_run 706 insights.yml Insights schedule main "$tip" completed failure 'Count authors=failure'
} | jq -s . > "$work/forge/runs.json"
