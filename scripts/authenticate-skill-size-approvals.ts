import { resolve } from 'node:path';
import {
  authenticateSizeApprovals,
  sizeBaseline
} from './skill-size-baseline.ts';

try {
  const [checkout, ...extra] = process.argv.slice(2);
  if (!checkout || extra.length)
    throw new Error(
      'Usage: authenticate-skill-size-approvals.ts <candidate checkout>'
    );
  const root = resolve(checkout);
  const { revision } = sizeBaseline(root, process.env);
  process.stdout.write(
    JSON.stringify(authenticateSizeApprovals(root, revision)) + '\n'
  );
} catch (error) {
  process.stderr.write((error as Error).message + '\n');
  process.exitCode = 1;
}
