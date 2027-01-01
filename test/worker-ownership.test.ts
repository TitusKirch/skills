import { it } from 'node:test';
import { checkSettlementConflict } from './fixtures/t3.ts';

for (const [field, change] of Object.entries({
  project: { projectId: 'project-b' },
  parent: { parentThreadId: 'main' }
})) {
  it('holds a settled writer on a different ' + field, () =>
    checkSettlementConflict(() => change)
  );
  it('holds a settled writer on a different checkout and ' + field, () =>
    checkSettlementConflict((worktreePath) => ({ worktreePath, ...change }))
  );
}

it('retains a proven parent change when other exit evidence is missing', () =>
  checkSettlementConflict(() => ({
    parentThreadId: 'main',
    projectId: undefined,
    worktreePath: undefined,
    status: undefined
  })));
