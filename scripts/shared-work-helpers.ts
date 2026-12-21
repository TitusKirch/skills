import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import type { Paths, Skill } from './gen-skills.ts';

export const coreName = 'tituskirch-core';

export const helperSources = {
  'resolve-config': 'resolver',
  'work-loop': 'workLoop',
  worklock: 'worklock',
  'verify-run': 'verifyRun'
} as const;
export type Helper = keyof typeof helperSources;

export function selectRuntime(
  source: string,
  sections: { dispatch: boolean; installer?: boolean; optional?: boolean }
) {
  const runtime = source.replace(
    /^[ \t]*# region (dispatch|installer|optional)\n([\s\S]*?)^[ \t]*# endregion \1\n/gm,
    (_, section: keyof typeof sections, body: string) =>
      sections[section] ? body : ''
  );
  if (/^[ \t]*# (?:end)?region /m.test(runtime))
    throw new Error('Unmatched installed runtime section');
  return runtime;
}

export function sharedHelpers(files: ReadonlySet<string>): Helper[] {
  const helpers = (Object.keys(helperSources) as Helper[]).filter((helper) =>
    files.has(`${helper}.sh`)
  );
  return helpers.some((helper) => helper !== 'resolve-config') ? helpers : [];
}

export function copyStandaloneSkill(
  paths: Paths,
  source: string,
  target: string
) {
  const declaration = readFileSync(join(source, 'dependencies.tsv'), 'utf8');
  cpSync(source, target, {
    recursive: true,
    verbatimSymlinks: true,
    filter: (entry) => entry !== join(source, 'evals')
  });
  const bundled = new Set<string>();
  const rebound = declaration.replace(
    /^core\t([a-z-]+)\t(\d+)\tshared\ttituskirch-core$/gm,
    (_, name: Helper, version: string) => {
      const entry = `templates/${name}.sh`;
      writeFileSync(
        join(target, entry),
        selectRuntime(readFileSync(paths[helperSources[name]], 'utf8'), {
          dispatch: false
        })
      );
      bundled.add(`file\t${entry}`);
      return `core\t${name}\t${version}\tstandalone\t${entry}`;
    }
  );
  if (bundled.size) {
    const rows = rebound
      .split('\n')
      .filter((row) => !bundled.has(row))
      .join('\n');
    writeFileSync(join(target, 'dependencies.tsv'), rows);
    writeFileSync(
      join(target, 'templates/check-dependencies.sh'),
      selectRuntime(
        readFileSync(join(paths.root, 'scripts/check-dependencies.sh'), 'utf8'),
        {
          dispatch: false,
          optional: /^optional\t/m.test(rows)
        }
      )
    );
  }
  const reference = join(target, 'REFERENCE.md');
  if (existsSync(reference)) {
    const content = readFileSync(reference, 'utf8');
    const rollback = content.replace(
      /^- \*\*Shared work helpers\*\*[^\n]*\n/m,
      ''
    );
    if (rollback !== content) writeFileSync(reference, rollback);
  }
}

export function exportStandalone(
  paths: Paths,
  skills: Skill[],
  output: string
) {
  mkdirSync(output);
  try {
    for (const skill of skills)
      copyStandaloneSkill(
        paths,
        join(paths.skills, skill.path),
        join(output, skill.name)
      );
  } catch (error) {
    rmSync(output, { recursive: true, force: true });
    throw error;
  }
}
