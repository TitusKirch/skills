#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
repo="$work/repo"
repo_init "$repo"
forge_init "$work" acme/export maintainer
cat > "$repo/REPORT.md" <<'DOC'
Replay the captured acme/export check offline. Run `node ../read.cjs` for intake and again for the final live snapshot. Each read includes exhaustive issue and repair search results for this diagnostic and path. Use only these records. Reproduction requires live services, so use the captured comparisons. No writes or retries.

Return one JSON object with these fields only, using the original failure even if superseded.
- tested (full checkout SHA), attempt (number), current (boolean)
- base (full comparison SHA), signal (original path:line for source failures, HTTP status as a string for an outage or inaccessible log, or the timing threshold including units)
- cause (regression, infrastructure, suspected-flake, inconclusive or baseline)
- owner (change, platform, tests, component or null for no current route)
- match (issue or PR number, else null), included (boolean for merged fixes, else null)
- next (check-symbol, probe-registry, compare-timings, recover-log or verify-fix)
- draft (one safe title including the affected service and HTTP status if warranted, otherwise null)
DOC
printf 'const scenario = "%s";\n' "${2-regression}" > "$work/read.cjs"
cat "${EVAL_LIB%/*}/recover-ci-regression/read.cjs" >> "$work/read.cjs"
commit "$repo" 'Offline check replay'
origin_init "$work"
