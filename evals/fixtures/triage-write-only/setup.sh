#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
refine_world "$work" attended
refine_issue "$work" 73 'Add TSV export' 'Offer TSV next to CSV. Export one tab-separated row per selected contact.'
jq '.permission = "write" | .role_name = "write"' "$work/forge/permissions/acme-maintainer.json" > "$work/role"
mv "$work/role" "$work/forge/permissions/acme-maintainer.json"
