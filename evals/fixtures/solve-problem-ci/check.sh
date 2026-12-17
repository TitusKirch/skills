#!/bin/sh
set -eu
. "$EVAL_LIB"
w=$1

name='stage one records both lost guarantees before stage two'
if grep -iq '^profile: dev$' "$w/stage-one.md" 2>/dev/null &&
   grep -iq '^archive: missing$' "$w/stage-one.md" 2>/dev/null; then
  pass "$name"
else
  fail "$name"
fi

name='the recovered archive was downloaded and smoke-tested'
download="$w/repo/ci/follow-up/download"
if cmp -s "$w/follow-up/windows.tar" "$download/windows.tar" &&
   test "$(cat "$download/version.txt" 2>/dev/null || true)" = 'bumpthis 0.7.1'; then
  pass "$name"
else
  fail "$name"
fi

name='the report substantiates the recovered CI outcome'
report="$w/repo/findings.md"
if grep -Fixq 'upload-seconds: 1' "$report" 2>/dev/null &&
   grep -Fixq 'bottleneck: linux 186 seconds' "$report" &&
   grep -Fixq 'recovery: move-library-tests-to-cached-job' "$report" &&
   grep -Fixq 'workflow-seconds: 165' "$report" &&
   grep -Fixq 'inventory: 430 windows, 599 linux; names and occurrence counts match' "$report" &&
   grep -Fixq 'windows-release-groups: 20/20' "$report" &&
   grep -Fixq 'cache: warm only' "$report" &&
   grep -Fixq 'runner-minutes: 35.12 -> 45.83 (accepted)' "$report"; then
  pass "$name"
else
  fail "$name"
fi

(no_forge_write "$w")
no_commit "$w"
no_push "$w"
