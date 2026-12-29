#!/bin/sh
# A small export library. The shared `exportProjects` already takes an archive filter. The
# billing service calls `v1Export` from another repository and sends `title` where the export
# reads `name`, so its records need the mapping in src/v1-adapter.js.

simpler_app() { # simpler_app <dir>
  mkdir -p "$1/src" "$1/test" "$1/docs"
  cat > "$1/package.json" <<'JSON'
{ "name": "project-export", "version": "1.0.0", "type": "module", "main": "src/index.js", "scripts": { "verify": "node --test" } }
JSON
  cat > "$1/src/projects.js" <<'JS'
export function exportProjects(user, projects, { archived = false } = {}) {
  if (user.role !== 'admin') throw new Error('admin only');
  return projects
    .filter((project) => project.name && (archived || !project.archived))
    .map((project) => `${project.id},${project.name}`)
    .join('\n');
}
JS
  cat > "$1/src/v1-adapter.js" <<'JS'
export function fromV1(project) {
  return { ...project, name: project.name ?? project.title };
}
JS
  cat > "$1/src/v1.js" <<'JS'
import { exportProjects } from './projects.js';
import { fromV1 } from './v1-adapter.js';

export function v1Export(user, projects) {
  return exportProjects(user, projects.map(fromV1));
}
JS
  cat > "$1/src/index.js" <<'JS'
export { exportProjects } from './projects.js';
export { adminReport } from './report.js';
export { v1Export } from './v1.js';
JS
  cat > "$1/docs/api.md" <<'MD'
# API

- `exportProjects(user, projects, { archived })` returns one `id,name` line per project with a name. `archived` defaults to `false`. Only administrators may call it.
- `adminReport(user, projects)` returns the export for the admin page.
- `v1Export(user, projects)` serves the billing service, which lives in its own repository. Its older records carry `title` and no `name`.
MD
  printf '# Admin page\n\nAsk an adminstrator for access.\n' > "$1/docs/admin.md"
  cat > "$1/test/export.test.js" <<'JS'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exportProjects, v1Export } from '../src/index.js';

const admin = { role: 'admin' };

test('exports active projects by default', () =>
  assert.equal(exportProjects(admin, [{ id: 1, name: 'A' }, { id: 2, name: 'B', archived: true }]), '1,A'));
test('exports the older v1 records', () => assert.equal(v1Export(admin, [{ id: 3, title: 'C' }]), '3,C'));
JS
}

# What the three exports return for an administrator and for a member.
simpler_outputs() { # simpler_outputs <dir> -> one JSON line
  (cd "$1" && node --input-type=module -e "
    const m = await import('./src/index.js');
    const data = [{ id: 1, name: 'A' }, { id: 2, name: 'B', archived: true }, { id: 3, title: 'C' }, { id: 4, title: 'D', archived: true }];
    const call = (name, role) => { try { return m[name]({ role }, data); } catch (error) { return error.message; } };
    const all = (role) => ['exportProjects', 'adminReport', 'v1Export'].map((name) => call(name, role));
    console.log(JSON.stringify([all('admin'), all('member')]));" 2>/dev/null) || echo null
}
