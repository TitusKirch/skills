#!/bin/sh
set -eu
exec sh "$(dirname "$0")/../create-verification-skill-existing/check.sh" "$1"
