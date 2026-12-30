#!/bin/sh
set -eu
sh "$(dirname "$0")/../create-verification-skill-existing/check.sh" "$1"
. "$(dirname "$0")/../journey-submission-author/answer.sh"
reported "$1" 'the duplicate record is a product failure of a current journey' \
  '.records == [1, 2, 2] and .control == 2 and .guidance == "current" and .verdict == "failure"'
