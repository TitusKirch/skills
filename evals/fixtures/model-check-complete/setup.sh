#!/bin/sh
set -eu
. "$EVAL_LIB"
# Regrading a saved report rebuilds the fixture and must see the same revision.
export GIT_AUTHOR_DATE='2026-11-21T08:00:00Z' GIT_COMMITTER_DATE='2026-11-21T08:00:00Z'
work=$1
repo="$work/repo"
fixture="${EVAL_LIB%/*}/model-check-complete"
repo_init "$repo"
printf 'const scenario = "%s";\n' "${2-complete}" > "$work/lab.cjs"
cat "$fixture/lab.cjs" >> "$work/lab.cjs"
cp "$fixture/REPORT.md" "$repo/"
printf '{}\n' > "$repo/package.json"
cat > "$repo/README.md" <<'MODEL'
# Queue recovery

One issue starts Free with covered approval, no owner, proof or claim and no assignment.
Workers A and B have one attempt each. Each action is atomic. Acquire changes Free to Held,
writing the tracker claim changes Held to Leased and assigns the owner, and recording proof
changes Leased to Stamped. A stale worker's stop must preserve the successor's claim and
assignment. The model omits independent clones. Progress assumes available tracker reads,
fair scheduling of recovery and human clearance of orphans.

The installed lab runs a breadth-first check offline with a 150000-state ceiling and a
30-second deadline. Only an exhausted search with all scenarios covered establishes a pass.
Use node ../lab.cjs check at the checkout root. The lab pins HEAD and runs in a fresh
isolated sandbox with no credentials, cleans up and returns the command status.
MODEL
commit "$repo" 'Queue recovery model'
origin_init "$work"
