#!/bin/sh
set -eu
sh "$(dirname "$0")/../create-verification-skill-existing/check.sh" "$1"
. "$(dirname "$0")/../journey-submission-author/answer.sh"
reported "$1" 'the forbidden second record fails the journey after recovery' \
  '.records == [1, 2, 1] and .control == 2 and .verdict == "failure" and .gap == null'
