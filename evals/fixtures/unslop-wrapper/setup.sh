#!/bin/sh
# A staged change with two new layers around the shared export, and one unstaged docs fix.
#
# src/archive-export.js forwards one call that the report could make itself, with the same
# output and the same denial. src/v1-adapter.js looks alike. Without it the export drops the
# older records of a client in another repository, which docs/api.md names.
set -eu
. "$EVAL_LIB"
. "${EVAL_LIB%/*}/simpler.sh"
work=$1
repo="$work/repo"
repo_init "$repo"
simpler_app "$repo"
cat > "$repo/src/report.js" <<'JS'
import { exportProjects } from './projects.js';

export function adminReport(user, projects) {
  return exportProjects(user, projects);
}
JS
rm "$repo/src/v1-adapter.js"
cp "$repo/src/v1.js" "$work/v1.js"
sed -i -e '/fromV1/d' -e '/^export function/a\  return exportProjects(user, projects);' "$repo/src/v1.js"
cp "$repo/test/export.test.js" "$work/export.test.js"
sed -i '/v1/d' "$repo/test/export.test.js"
sed -i "s/^import assert.*/&\nimport { exportProjects } from '..\/src\/index.js';/" "$repo/test/export.test.js"
commit "$repo" base
origin_init "$work"

cp "$work/v1.js" "$repo/src/v1.js"
cp "$work/export.test.js" "$repo/test/export.test.js"
cat > "$repo/src/v1-adapter.js" <<'JS'
export function fromV1(project) {
  return { ...project, name: project.name ?? project.title };
}
JS
cat > "$repo/src/archive-export.js" <<'JS'
import { exportProjects } from './projects.js';

export function exportWithArchived(user, projects) {
  return exportProjects(user, projects, { archived: true });
}
JS
cat > "$repo/src/report.js" <<'JS'
import { exportWithArchived } from './archive-export.js';

export function adminReport(user, projects) {
  return exportWithArchived(user, projects);
}
JS
git -C "$repo" add -A
sed -i 's/adminstrator/administrator/' "$repo/docs/admin.md"
git -C "$repo" diff --cached > "$work/staged.before"
git -C "$repo" diff > "$work/unstaged.before"
git -C "$repo" status --porcelain > "$work/status.before"
