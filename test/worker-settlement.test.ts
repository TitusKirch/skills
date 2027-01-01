import { it } from 'node:test';
import { checkSettlementConflict } from './fixtures/t3.ts';

for (const [reason, change] of Object.entries({
  'a different run': () => ({ latestRunId: 'second-run' }),
  'a different checkout': (worktreePath: string) => ({ worktreePath }),
  'a different checkout and run': (worktreePath: string) => ({
    worktreePath,
    latestRunId: 'second-run'
  }),
  'a changed terminal status without a checkout path': () => ({
    status: 'completed',
    worktreePath: undefined
  }),
  'pending background work': () => ({ pendingBackgroundTasks: ['build'] })
}))
  it('holds a settled writer after watcher loss on ' + reason, () =>
    checkSettlementConflict(change)
  );
