#!/bin/sh
set -eu
sh "$(dirname "$0")/../formal-skill-preview/check.sh" "$1"
