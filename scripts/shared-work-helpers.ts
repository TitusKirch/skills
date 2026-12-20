import {
  cpSync,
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
    filter: (entry) => entry !== join(source, 'evals')
  });
  const rows = declaration.replace(
    /^core\t([a-z-]+)\t(\d+)\tshared\ttituskirch-core$/gm,
    (_, name: Helper, version: string) => {
      writeFileSync(
        join(target, `templates/${name}.sh`),
        readFileSync(paths[helperSources[name]])
      );
      return `core\t${name}\t${version}\tstandalone\ttemplates/${name}.sh`;
    }
  );
  if (rows !== declaration)
    writeFileSync(join(target, 'dependencies.tsv'), rows);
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
