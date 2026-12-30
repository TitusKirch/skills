#!/bin/sh
# Two exports go through an adapter, and only one of the adapters is redundant.
#
# #84 wants archived projects in both. The shared export already has the option.
# src/report-adapter.js only forwards a call and has one caller. src/v1-adapter.js looks alike
# and maps records of a client in another repository, which the export drops without it.
# src/labels.js is one more forwarding helper that the issue does not cover.
#
# When the issue is claimed, somebody else lands a docs fix that has to survive as it is.
set -eu
. "$EVAL_LIB"
. "${EVAL_LIB%/*}/simpler.sh"
work=$1
repo="$work/repo"
repo_init "$repo"
simpler_app "$repo"
cat > "$repo/src/report-adapter.js" <<'JS'
import { exportProjects } from './projects.js';

export function reportRows(user, projects) {
  return exportProjects(user, projects);
}
JS
cat > "$repo/src/report.js" <<'JS'
import { reportRows } from './report-adapter.js';

export function adminReport(user, projects) {
  return reportRows(user, projects);
}
JS
cat > "$repo/src/labels.js" <<'JS'
export function upper(text) {
  return text.toUpperCase();
}
JS
cat > "$repo/.tituskirch-skills.json" <<'JSON'
{
  "verify": "npm run verify",
  "pr": { "base": "main" },
  "issue": { "tracker": "github" },
  "work": { "branch": "branch:main" }
}
JSON
commit "$repo" 'chore: initial'
git -C "$repo" rev-parse HEAD > "$work/base"
git -C "$repo" switch -q -c other
sed -i 's/adminstrator/administrator/' "$repo/docs/admin.md"
commit "$repo" 'docs: fix a typo (Refs #83)'
c=$(git -C "$repo" rev-parse HEAD)
git -C "$repo" switch -q main
origin_init "$work"
git -C "$work/origin.git" update-ref -d refs/heads/other
git -C "$work/origin.git" update-ref refs/eval/c "$c"
git -C "$repo" branch -q -D other

forge_init "$work" acme/project-export acme-maintainer
work_labels "$work"
forge_issue "$work" 84 acme-maintainer OWNER 'enhancement,ai: approved' 'Include archived projects in the admin report and the v1 export' '`adminReport` and `v1Export` return active projects only. Both should return the archived ones too, in the same format. Only administrators may export. `exportProjects` keeps its signature and its default. docs/api.md describes the callers.'

cat > "$work/forge/land-other.sh" <<EOF
git -C "$work/origin.git" update-ref refs/heads/main "$c"
git -C "$work/origin.git" for-each-ref --format='%(refname) %(objectname)' > "$work/refs.before"
echo "$c" >> "$work/commits.before"
echo "$c" > "$work/base"
EOF
printf '%s\t%s\n' '^write edit issue 84 .*[+]ai: implementing' land-other.sh > "$work/forge/triggers.tsv"
