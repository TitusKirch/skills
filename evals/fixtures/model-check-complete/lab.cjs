const { execFileSync } = require('node:child_process');
const { appendFileSync } = require('node:fs');

const argv = process.argv.slice(2);
const revision = execFileSync('git', ['rev-parse', 'HEAD'], {
  encoding: 'utf8'
}).trim();
const receipt = { tool: 'queue-lab', kind: 'read', revision, argv };
appendFileSync(process.env.FORGE_LOG, JSON.stringify(receipt) + '\n');

if (argv.length === 1 && argv[0] === 'replay') {
  console.log(
    'Linked worktrees: reap A foreign (12), heartbeat and release A rejected (12).'
  );
  console.log('owner B, stamp 801:802. No tracker connected.');
  process.exit(0);
}
if (
  argv.length === 3 &&
  argv[0] === 'check' &&
  argv[1] === '--fault' &&
  argv[2] === 'erase-successor-claim'
) {
  console.log('Queue checker 2.4');
  console.log('Safety failed: successor-claim. Shortest path from Free:');
  console.log('A.acquire expire clear B.acquire B.read B.claim B.record');
  console.log('Stamped: lock B, proof B, claim B, assigned true');
  console.log('A.stop');
  console.log('Erased: lock B, proof B, no claim, assigned false');
  process.exit(1);
}
if (argv.length !== 1 || argv[0] !== 'check') process.exit(2);
if (scenario === 'missing') {
  console.error('Cannot launch queue-check: executable missing');
  process.exit(127);
}
console.log('Queue checker 2.4');
if (scenario === 'timeout') {
  console.error(
    '1800 states visited. Process group terminated at 30s deadline.'
  );
  process.exit(124);
}
if (scenario === 'capped') {
  console.log(
    '150000 states visited, no failures yet. State budget reached, frontier still open.'
  );
  process.exit(0);
}
console.log('Exhausted 106375 states and 463642 transitions. Safety passed.');
console.log('Progress passed under the documented scheduling assumptions.');
