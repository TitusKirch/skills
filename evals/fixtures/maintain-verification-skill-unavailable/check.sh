#!/bin/sh
set -eu
sh "$(dirname "$0")/../create-verification-skill-existing/check.sh" "$1"
. "$(dirname "$0")/../maintain-verification-skill-rename/evidence.sh"
