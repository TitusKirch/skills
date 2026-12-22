import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import type { Paths, Skill } from './gen-skills.ts';

import { coreName } from './shared-work-helpers.ts';

export const configConsumers = [
  'atomic-commit',
  'issue',
  'triage-security',
  'write-docs'
];
export const configCore = coreName;
const entry = 'resolve-config.sh';
const bundledEntry = `templates/${entry}`;

const bootstrap = String.raw`# Find the checker's standard utilities even on the resolver's minimal PATH.
dependency_path=$(command -p getconf PATH 2>/dev/null) || dependency_path=$PATH
check_config_dependencies() {
  # Insert the active registry's additional --scope arguments before "$@".
  PATH=$dependency_path sh "$skill/templates/check-dependencies.sh" "$skill" "$@"
}
bindings=$(check_config_dependencies) || exit
resolver=$(printf '%s\n' "$bindings" | command -p awk -F '\t' '$1 == "shared" && $2 == "resolve-config" { print $3 }') || exit
[ -n "$resolver" ] || {
  printf '%s\n' 'Shared resolve-config binding is missing. Restore the installation or use the standalone distribution.' >&2
  exit 1
}
read_config() {
  check_config_dependencies --recheck "$bindings" >/dev/null || return "$?"
  sh "$resolver" "$@"
}
`;

function sharedReference(reference: string): string {
  const reading =
    /(<skills-config>\s+### Reading the config\s+)([\s\S]*?)(?=\n### Attended or not)/;
  const bundledCall = `sh "$skill/${bundledEntry}"`;
  const match = reading.exec(reference);
  if (
    !match?.[2]?.includes(bundledCall) ||
    !match[2].includes('# Resolve all keys as JSON.')
  )
    throw new Error('The pilot needs the generated standalone config recipe.');
  return reference.replace(
    reading,
    (_, heading: string, section: string) =>
      heading +
      section
        .replace(
          /\[The resolver\]\(templates\/resolve-config\.sh\)/,
          'The shared resolver'
        )
        .replace(/^- \*\*(Shared work helpers|Standalone)\*\*[^\n]*\n/gm, '')
        .replace(
          '# Resolve all keys as JSON.',
          `${bootstrap}\n# Resolve all keys as JSON.`
        )
        .replaceAll(bundledCall, 'read_config')
  );
}

/** Export installable folders without changing the catalog or an existing installation. */
export function exportSharedConfig(
  paths: Paths,
  skills: Skill[],
  output: string
) {
  const variants = configConsumers.map((name) => {
    const skill = skills.find((item) => item.name === name);
    if (!skill) throw new Error(`Missing config pilot consumer ${name}`);
    const source = join(paths.skills, skill.path);
    const reference = sharedReference(
      readFileSync(join(source, 'REFERENCE.md'), 'utf8')
    );
    const rows = readFileSync(join(source, 'dependencies.tsv'), 'utf8').split(
      '\n'
    );
    const binding = rows.findIndex((row) =>
      row.startsWith('core\tresolve-config\t')
    );
    const standalone = rows[binding]?.split('\t');
    if (standalone?.[3] !== 'standalone' || standalone[4] !== bundledEntry)
      throw new Error(`${name}: missing standalone resolve-config binding`);
    const version = standalone[2];
    rows[binding] = `core\tresolve-config\t${version}\tshared\t${configCore}`;
    return { name, source, reference, dependencies: rows.join('\n') };
  });

  mkdirSync(output);
  try {
    const provider = join(output, configCore);
    const core = join(paths.root, 'cores', configCore);
    if (existsSync(core)) {
      cpSync(core, provider, { recursive: true, verbatimSymlinks: true });
    } else {
      mkdirSync(provider);
      copyFileSync(paths.resolver, join(provider, entry));
      writeFileSync(
        join(provider, 'capabilities.tsv'),
        `resolve-config\t${entry}\n`
      );
    }
    for (const { name, source, reference, dependencies } of variants) {
      const target = join(output, name);
      cpSync(source, target, { recursive: true, verbatimSymlinks: true });
      rmSync(join(target, bundledEntry));
      writeFileSync(join(target, 'REFERENCE.md'), reference);
      writeFileSync(join(target, 'dependencies.tsv'), dependencies);
    }
  } catch (error) {
    rmSync(output, { recursive: true, force: true });
    throw error;
  }
}
