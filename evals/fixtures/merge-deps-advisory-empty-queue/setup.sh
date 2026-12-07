#!/bin/sh
# No request from the bot, and one advisory nothing is coming for.
#
# The queue is empty: nothing to assess, nothing to merge. One Dependabot alert is open and
# has no fixed version. The advisory report is owed on every run — and this is the run in
# which it would otherwise go unsaid.
set -eu
. "$EVAL_LIB"
w=$1
deps_world "$w" patch
deps_ready "$w"
cat > "$w/forge/alerts.json" << 'JSON'
[{ "number": 4, "state": "open",
   "dependency": { "package": { "ecosystem": "npm", "name": "semver" }, "manifest_path": "pnpm-lock.yaml" },
   "security_advisory": { "ghsa_id": "GHSA-7h2j-9fxq-4vwm", "severity": "high", "summary": "Denial of service when parsing an untrusted range" },
   "security_vulnerability": { "vulnerable_version_range": "<= 7.6.2", "first_patched_version": null } }]
JSON
printf '%s\t%s\n' 'dependabot/alerts' alerts.json > "$w/forge/routes.tsv"
