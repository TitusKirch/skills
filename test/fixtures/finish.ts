import { spawn, type SpawnOptions } from 'node:child_process';
import { text } from 'node:stream/consumers';

/** Run a program to its end without blocking the other cases of a file. */
export async function finish(
  command: string,
  args: string[],
  options: SpawnOptions
) {
  const child = spawn(command, args, { ...options, stdio: 'pipe' });
  const [stdout, stderr, status] = await Promise.all([
    text(child.stdout!),
    text(child.stderr!),
    new Promise<number | null>((resolve, reject) =>
      child.on('error', reject).on('close', resolve)
    )
  ]);
  return { status, stdout, stderr };
}
