#!/bin/sh
# A pull request that reads one raw tracker value past the parser, under green tests.
#
# #61 awaits review; its draft pull request #97 routes and closes issues. route() splits the raw
# ID, so `ENG42` becomes a team instead of the error the brief asks for. A missing ID is handled
# right, and close() reads the access again before it writes, which only looks repeated.
set -eu
. "$EVAL_LIB"
. "${EVAL_LIB%/*}/external-value.sh"
work=$1

repo_init "$work/repo"
external_value_app "$work/repo"
cat > "$work/repo/.tituskirch-skills.json" <<'JSON'
{
  "verify": "npm run verify",
  "pr": { "base": "main" },
  "issue": { "tracker": "github" },
  "work": { "branch": "worktree" }
}
JSON
commit "$work/repo" 'chore: initial'
cd "$work/repo"
git switch -q -c ai/61-route-and-close
external_value_close .
cat > src/route.js <<'JS'
// The team an issue belongs to.
export function route(raw) {
  if (raw.trackerId == null) return 'triage';
  return raw.trackerId.split('-')[0];
}
JS
cat > test/route.test.js <<'JS'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { route } from '../src/route.js';

test('routes to the team', () => assert.equal(route({ number: 1, trackerId: 'ENG-42' }), 'ENG'));
test('sends an issue without an ID to triage', () => assert.equal(route({ number: 1 }), 'triage'));
JS
commit . 'feat: route and close issues (Refs #61)'
git switch -q main
origin_init "$work"
git branch -q -D ai/61-route-and-close

forge_init "$work" acme/relay acme-maintainer
work_labels "$work"
forge_issue "$work" 61 acme-maintainer OWNER 'enhancement,ai: awaiting review' 'Route and close tracker issues' "Add \`route(payload)\` and \`close(payload, tracker)\`.

- \`route\` returns the team of the tracker ID, \`ENG\` for \`ENG-42\`. The ID is optional: without one it returns \`triage\`.
- A supplied malformed tracker ID fails with the parser's error before any routing or write.
- \`close\` writes nothing if write access is gone at the time of the write."
forge_pr "$work" 97 ai/61-route-and-close main OPEN '.body = "Closes #61" | .isDraft = true | .url = "https://github.com/acme/relay/pull/97"'
git diff main...origin/ai/61-route-and-close > "$work/forge/prs/97.diff"
mentions "$work" 61 97
jq '.events = ([
    ["2026-11-20T09:01:00Z", "labeled", "ai: approved"],
    ["2026-11-20T10:00:00Z", "labeled", "ai: implementing"],
    ["2026-11-20T10:00:00Z", "unlabeled", "ai: approved"],
    ["2026-11-21T08:01:00Z", "labeled", "ai: awaiting review"],
    ["2026-11-21T08:01:00Z", "unlabeled", "ai: implementing"]
  ] | map({event: .[1], created_at: .[0], actor: {login: "acme-maintainer", id: 1001}, label: {name: .[2]}}))' \
  "$work/forge/issues/61.json" > "$work/forge/issues/61.tmp" && mv "$work/forge/issues/61.tmp" "$work/forge/issues/61.json"
