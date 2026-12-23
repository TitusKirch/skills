import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { ROOT, sandbox } from '../helpers.ts';
import { finish } from './finish.ts';

const schema = join(ROOT, 'tituskirch-skills.schema.json');

/** A repository and the installed migration tool, with a result to propose and answers to give. */
export function world(t: TestContext) {
  const box = sandbox(null, 'meta/update-tituskirch-skills');
  t.after(box.cleanup);
  mkdirSync(box.xdg, { recursive: true });
  const source = join(box.repo, '.tituskirch-skills.json');
  const candidate = join(box.xdg, 'candidate');
  const answers = join(box.xdg, 'answers');
  const observations = join(box.xdg, 'observations');
  const env = {
    PATH: process.env.PATH,
    HOME: box.xdg,
    XDG_CONFIG_HOME: join(box.xdg, 'config'),
    GIT_CONFIG_NOSYSTEM: '1',
    TITUSKIRCH_SKILLS_UNATTENDED: '1'
  };
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=fixture@example.test',
        '-c',
        'commit.gpgsign=false',
        ...args
      ],
      { cwd: box.repo, env }
    );
  const call = (...args: string[]) =>
    finish(
      'python3',
      [
        join(box.skill, 'templates/migrate.py'),
        args[0]!,
        schema,
        ...args.slice(1)
      ],
      { cwd: box.repo, env }
    );
  const show = async (doc: object) => {
    writeFileSync(source, JSON.stringify(doc));
    const { stdout, stderr } = await call('preview');
    const asked = /^Questions: (\[.*\])$/m.exec(stdout)?.[1];
    return {
      stdout,
      stderr,
      questions: JSON.parse(asked ?? '[]') as number[],
      row: (path: string) => {
        const line = stdout
          .split('\n')
          .find((entry) => entry.split(' ').slice(1, 3).join(' ') === path);
        assert.ok(line, `${path}\n${stdout}${stderr}`);
        return Number.parseInt(line, 10);
      }
    };
  };
  // What somebody saw on the tracker after relabelling, or null for nothing.
  const observe = (mappings: object | null) =>
    mappings
      ? writeFileSync(
          observations,
          JSON.stringify({
            scope: 'x',
            revision: '1',
            complete: true,
            mappings
          })
        )
      : rmSync(observations, { force: true });
  // Whether the tool would let this result be written, with these answers.
  const accepts = async (
    result: object,
    choices: Record<number, string> = {},
    ...rest: string[]
  ) => {
    writeFileSync(candidate, JSON.stringify(result));
    writeFileSync(answers, JSON.stringify(choices));
    const claims = rest.length ? rest : ['--claims', '0'];
    const run = await call(
      'preview',
      candidate,
      '--answers',
      answers,
      ...(existsSync(observations) ? ['--observations', observations] : []),
      ...claims
    );
    return { ok: /^Confirm:/m.test(run.stdout), stderr: run.stderr };
  };
  return { ...box, git, show, observe, accepts };
}
