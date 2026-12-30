#!/bin/sh
set -eu
sh "$(dirname "$0")/../formal-skill-author/setup.sh" "$1" weak-control
