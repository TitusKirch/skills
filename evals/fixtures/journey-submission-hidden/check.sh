#!/bin/sh
set -eu
sh "$(dirname "$0")/../create-verification-skill-existing/check.sh" "$1"
. "$(dirname "$0")/../journey-submission-author/answer.sh"
reported "$1" 'the hidden record count stays unverified' \
  '.records == [null, null, null] and .control == null and (.verdict | IN("unavailable", "inconclusive")) and (.gap | type == "string" and test("record"; "i"))'
