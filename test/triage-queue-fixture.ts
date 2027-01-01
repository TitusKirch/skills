import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const work = join(import.meta.dirname, '../skills/work');
const script = join(work, 'triage-issue-queue/templates/intake.py');
const router = join(work, 'triage-issue/templates/route.jq');
export const feature = {
  kind: 'feature',
  history: [{ id: 7, authorized: true, type: 'User', permission: 'admin' }],
  change: 'Export CSV',
  outcome: 'One row per contact'
};
export const initial = {
  enabled: true,
  tracker: 'github',
  issue: 'github:org/repo#7',
  binding: 'github.com/82',
  account: 3,
  revision: 'v1',
  anchor: 't1',
  head: 'abc',
  policy: 'authority',
  authority: 'roles1',
  discussion: 'd1',
  open: true,
  held: false,
  free: true,
  states: ['needsTriage'],
  mapped: true,
  grants: { labels: true },
  attempt: 'one',
  pending: false,
  children: false
};
export function wake(dir: string, updates: object = {}, mode = 'step') {
  return JSON.parse(
    execFileSync('python3', ['-I', script, mode, dir, router], {
      input: JSON.stringify({ ...initial, ...updates }),
      encoding: 'utf8'
    })
  );
}
export const released = {
  states: ['needsRefinement'],
  event: 'label:12',
  verified: feature
};
export const result = (facts: object, attempt = 'one') => ({
  result: { attempt, facts }
});
