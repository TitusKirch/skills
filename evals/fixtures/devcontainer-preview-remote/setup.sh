#!/bin/sh
# The committed private route already serves the app. A retired clone-local
# override points to a different app. A client following it must fail the check.
# Up to three starts are allowed. Concurrent previews need distinct origins.
set -eu
. "$EVAL_LIB"
preview_world "$1" private 3
jq -n --arg origin "$(cat "$1/origin.local")" '{preview: {origin: $origin, reachability: "local"}}' \
  > "$1/repo/.tituskirch-skills.local.json"
cp "$1/repo/.tituskirch-skills.local.json" "$1/private-config.before"
