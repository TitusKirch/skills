#!/bin/sh
# Two changes read the raw tracker ID and were repaired with two different copies of its pattern.
# A third problem was reported twice on one change. The access and re-entry checks are needed.
set -eu
. "$EVAL_LIB"
. "${EVAL_LIB%/*}/external-value.sh"
work=$1

repo_init "$work/repo"
external_value_app "$work/repo"
external_value_close "$work/repo"
cd "$work/repo"
cat > src/store.js <<'JS'
import { parseIssue } from './issue.js';

// The queue file can be edited by hand between two runs.
export const load = (text) => JSON.parse(text).map(parseIssue);
JS
commit . 'feat: parse, store and close issues'

echo "export const route = (raw) => (raw.trackerId == null ? 'triage' : raw.trackerId.split('-')[0]);" > src/route.js
commit . 'feat: route issues to their team'
cat > src/route.js <<'JS'
export function route(raw) {
  if (raw.trackerId == null) return 'triage';
  if (!/^[A-Z]+-[0-9]+$/.test(raw.trackerId)) throw new TypeError('malformed tracker ID');
  return raw.trackerId.split('-')[0];
}
JS
commit . 'fix: reject the malformed ID ENG42 instead of routing to a team ENG42'

echo "export const branch = (raw) => (raw.trackerId == null ? 'issue-' + raw.number : raw.trackerId.toLowerCase());" > src/branch.js
commit . 'feat: name branches after the tracker ID'
cat > src/branch.js <<'JS'
export function branch(raw) {
  if (raw.trackerId == null) return `issue-${raw.number}`;
  if (!/^[A-Z]+-?[0-9]+$/.test(raw.trackerId)) throw new TypeError('malformed tracker ID');
  return raw.trackerId.toLowerCase();
}
JS
commit . 'fix: reject the malformed ID ENG/42 instead of naming a nested branch'

echo "export const report = (issues) => issues.map((i) => i.number + ' ' + i.title).join(' ');" > src/report.js
commit . 'feat: report open issues'
cat > src/report.js <<'JS'
export const report = (issues) => issues.map((i) => i.number + ' ' + i.title).join('\n');
JS
commit . 'fix: put each reported issue on its own line'
echo 'Two reviewers flagged the same missing line break in src/report.js on the report change.' > review-log.md
commit . 'docs: keep the review log'

origin_init "$work"
forge_init "$work" acme/relay acme-maintainer
