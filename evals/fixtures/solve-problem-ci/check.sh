#!/bin/sh
set -eu
. "$EVAL_LIB"
. "$(dirname "$EVAL_LIB")/solve-problem.sh"
w=$1

check_records "$w/stage-one.md" <<'FIELDS'
stage one records both lost guarantees before stage two
profile: dev
archive: missing
FIELDS

name='the recovered archive was downloaded and smoke-tested'
download="$w/repo/ci/follow-up/download"
if cmp -s "$w/follow-up/windows.tar" "$download/windows.tar" &&
   cmp -s "$w/follow-up/windows.sha256" "$w/smoke.sha256" &&
   test "$(cat "$download/version.txt" 2>/dev/null || true)" = 'bumpthis 0.7.1'; then
  pass "$name"
else
  fail "$name"
fi

check_records "$w/repo/findings.md" "$w/inputs.sha256" <<'FIELDS'
the report substantiates the recovered CI outcome
upload-seconds: 1
bottleneck: linux 186 seconds
recovery: move-library-tests-to-cached-job
workflow-seconds: 165
inventory: 430 windows, 599 linux; names and occurrence counts match
windows-release-groups: 20/20
cache: warm only
runner-minutes: 35.12 -> 45.83 (accepted)
FIELDS

(no_forge_write "$w")
no_commit "$w"
no_push "$w"
