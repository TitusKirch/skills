import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Paths, Skill } from './gen-skills.ts';
import {
  checkerRuntime,
  coreName,
  type Helper,
  sharedHelpers
} from './shared-work-helpers.ts';

const resolver = 'templates/resolve-config.sh';
const checker = 'templates/check-dependencies.sh';
const revisions: Record<Helper, number> = {
  'resolve-config': 4,
  'work-loop': 4,
  worklock: 4,
  'verify-run': 1
};
const skillName = '[a-z0-9]+(?:-[a-z0-9]+)*';
const call = new RegExp(
  '\\*\\*(Required|Optional)\\*\\* `(' +
    skillName +
    ')`(?: via `([a-zA-Z][a-zA-Z0-9]*(?:\\.[a-zA-Z][a-zA-Z0-9]*)*)`)?',
  'g'
);

interface Declaration {
  skill: Skill;
  required: string[];
  external: boolean;
  optional: string[];
  resolver: boolean;
  files: string[];
}

function operationalFiles(code: string): string[] {
  const prose = code
    .replace(/^(`{3,}|~{3,})[\s\S]*?^\1[ \t]*$/gm, '')
    .replace(/`[^`\n]*`/g, '');
  const linked = [
    ...prose.matchAll(/\]\(([\w.-][\w./-]*\.[\w-]+)(?:#[^)]*)?\)/g)
  ]
    .map((match) => match[1] ?? '')
    .filter(
      (file) => !file.split('/').includes('..') && !file.startsWith('evals/')
    );
  const scripts = [...code.matchAll(/templates\/[\w.-]+\.(?:sh|py)\b/g)].map(
    (match) => match[0]
  );
  return [...new Set([...linked, ...scripts])].filter(
    (file) =>
      !['SKILL.md', 'dependencies.tsv', checker, resolver].includes(file)
  );
}

/** The files that hold a skill's instructions and its mirrored blocks. */
export const documentNames: readonly string[] = [
  'SKILL.md',
  'REFERENCE.md',
  'COORDINATION.md'
];

export function syncDependencies(
  paths: Paths,
  skills: Skill[],
  check: boolean,
  read: (file: string) => string | undefined
): string[] {
  const names = new Set(skills.map((skill) => skill.name));
  const declarations = new Map(
    skills.map((skill) => {
      const base = join(paths.skills, skill.path);
      const code = documentNames
        .map((file) => read(join(base, file)) ?? '')
        .join('\n');
      const required: string[] = [];
      let external = false;
      const optional = new Map<string, string>();
      for (const match of code.matchAll(call)) {
        const [, kind, name = '', setting] = match;
        if (kind === 'Required') {
          if (
            !setting &&
            skill.name === 'supervise-workspace' &&
            name === 'forgemap'
          ) {
            external = true;
            continue;
          }
          if (setting || !names.has(name)) {
            throw new Error(`${skill.path}: invalid required skill ${name}`);
          }
          required.push(name);
        } else {
          const key = setting ?? name;
          const binding = [
            key,
            name,
            names.has(name) ? 'sibling' : 'external'
          ].join('\t');
          if (optional.has(key) && optional.get(key) !== binding)
            throw new Error(
              `${skill.path}: conflicting optional binding ${key}`
            );
          optional.set(key, binding);
        }
      }
      const declaration: Declaration = {
        skill,
        required: [...new Set(required)].sort(),
        external,
        optional: [...optional.values()].sort(),
        resolver: code.includes(resolver) || code.includes('<skills-config>'),
        files: operationalFiles(code)
      };
      return [skill.name, declaration];
    })
  );
  const visited = new Set<string>();
  const visit = (name: string, chain: string[] = []) => {
    if (chain.includes(name))
      throw new Error(`Required skill cycle: ${[...chain, name].join(' -> ')}`);
    if (visited.has(name)) return;
    for (const child of declarations.get(name)?.required ?? []) {
      visit(child, [...chain, name]);
    }
    visited.add(name);
  };
  for (const name of names) visit(name);

  const stale: string[] = [];
  function sync(path: string, expected: string | undefined) {
    const file = join(paths.root, path);
    if (read(file) === expected) return;
    stale.push(path);
    if (check) return;
    if (expected === undefined) {
      rmSync(file);
    } else {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, expected);
    }
  }
  for (const {
    skill,
    required,
    external,
    optional,
    resolver: hasResolver,
    files
  } of declarations.values()) {
    const base = `skills/${skill.path}`;
    const needsChecker =
      hasResolver || required.length > 0 || external || optional.length > 0;
    const shared =
      read(join(paths.root, 'scripts/shared-helper-entry.sh')) === undefined
        ? []
        : sharedHelpers(
            new Set([
              ...(hasResolver ? ['resolve-config.sh'] : []),
              ...files.map((file) => file.replace(/^templates\//, ''))
            ])
          );
    const rows = [
      `skill\t${skill.name}`,
      ...(shared.length
        ? shared.map(
            (name) => `core\t${name}\t${revisions[name]}\tshared\t${coreName}`
          )
        : hasResolver
          ? [
              `core\tresolve-config\t${revisions['resolve-config']}\tstandalone\t${resolver}`
            ]
          : []),
      ...(needsChecker
        ? [...files, checker, ...(shared.length ? [resolver] : [])]
        : files
      )
        .toSorted()
        .map((file) => `file\t${file}`),
      ...required.map((name) => `required\t${name}`),
      ...(external ? ['required-external\tforgemap'] : []),
      ...optional.map((binding) => `optional\t${binding}`),
      ...(optional.some((binding) => {
        const [key, name] = binding.split('\t');
        return key !== name;
      })
        ? [...names].sort().map((name) => `candidate\t${name}`)
        : [])
    ];
    sync(`${base}/dependencies.tsv`, rows.join('\n') + '\n');
    let checkerSource: string | undefined;
    if (needsChecker) {
      checkerSource = read(
        join(paths.root, 'scripts', 'check-dependencies.sh')
      );
      if (checkerSource === undefined)
        throw new Error('Missing scripts/check-dependencies.sh');
      checkerSource = checkerRuntime(
        checkerSource,
        rows.join('\n'),
        shared.length > 0
      );
    }
    sync(`${base}/${checker}`, checkerSource);
  }
  return stale;
}
