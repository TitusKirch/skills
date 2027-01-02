import { it } from 'node:test';
import { checkSettlementConflict } from './fixtures/t3.ts';

for (const [reason, change] of Object.entries({
  'a changed last run': () => ({ latestRunId: 'second-run' }),
  'an active run': (run: string) => ({ activeRunId: run }),
  'pending work': () => ({ pendingBackgroundTasks: ['build'] })
})) {
  it('holds ' + reason + ' when T3 omits the checkout', () =>
    checkSettlementConflict((_, run) => ({
      ...change(run),
      worktreePath: undefined
    }))
  );
  it('holds ' + reason + ' after clean worktree removal', () =>
    checkSettlementConflict((_, run) => change(run), true)
  );
}
