import {
  cpSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import type { Paths, Skill } from './gen-skills.ts';

export const coreName = 'tituskirch-skills-core';

export const helperSources = {
  'resolve-config': 'resolver',
  'work-loop': 'workLoop',
  worklock: 'worklock',
  'verify-run': 'verifyRun'
} as const;
export type Helper = keyof typeof helperSources;

// Bind launch protocols in standalone and shared checkers alike, including
// optional providers. The installer inspects every skill in the selected scope.
export function checkerRuntime(
  source: string,
  manifest: string,
  dispatch: boolean
) {
  const worker =
    /^(?:skill|required|optional|candidate)\t(?:[^\t\n]+\t)?(?:(?:implement|review|refine)-issue(?:-queue)?|maintain-repo|supervise-(?:repo|workspace)|design-brand|update-tituskirch-skills)(?:\t|$)/m.test(
      manifest
    );
  const installer = /^skill\tupdate-tituskirch-skills$/m.test(manifest);
  const optional = /^optional\t/m.test(manifest);
  // A leaf rejects call rows in its manifest. Its one visit cannot bind
  // competing providers, and it has no sibling graph to walk or normalize.
  const closure =
    worker || optional || /^required(?:-external)?\t/m.test(manifest);
  return selectRuntime(source, {
    dispatch,
    cleanup: /^core\tworklock\t/m.test(manifest),
    guard: /^core\t(work-loop|worklock)\t/m.test(manifest),
    installer,
    'shared-core':
      closure ||
      dispatch ||
      installer ||
      /^core\t[^\t\n]+\t[^\t\n]+\tshared\t/m.test(manifest),
    visit: installer || /^skill\tsupervise-(?:repo|workspace)$/m.test(manifest),
    closure,
    worker,
    external: installer || /^required-external\t/m.test(manifest),
    optional
  });
}

export function selectRuntime(
  source: string,
  sections: {
    dispatch: boolean;
    cleanup?: boolean;
    guard?: boolean;
    installer?: boolean;
    'shared-core'?: boolean;
    visit?: boolean;
    closure?: boolean;
    external?: boolean;
    worker?: boolean;
    optional?: boolean;
  }
): string {
  const runtime = source.replace(
    /^[ \t]*# region (dispatch|installer|shared-core|worker|optional|external|cleanup|guard|closure|visit)\n([\s\S]*?)^[ \t]*# endregion \1\n/gm,
    (_, section: keyof typeof sections, body: string) =>
      sections[section] ? selectRuntime(body, sections) : ''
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
  const reference = join(source, 'REFERENCE.md');
  const evals = join(source, 'evals');
  cpSync(source, target, {
    recursive: true,
    verbatimSymlinks: true,
    filter: (entry, destination) => {
      if (entry !== reference) return entry !== evals;
      const content = readFileSync(entry, 'utf8').replace(
        /^- \*\*Shared work helpers\*\*[^\n]*\n/m,
        ''
      );
      writeFileSync(destination, content, { flag: 'wx' });
      return false;
    }
  });
  const bundled = new Set<string>();
  const rebound = declaration.replace(
    /^core\t([a-z-]+)\t(\d+)\tshared\ttituskirch-skills-core$/gm,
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
      checkerRuntime(
        readFileSync(join(paths.root, 'scripts/check-dependencies.sh'), 'utf8'),
        rows,
        false
      )
    );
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
