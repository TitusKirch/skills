import { execFileSync } from 'node:child_process';
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readdirSync,
  readFileSync,
  writeFileSync
} from 'node:fs';
import { join, resolve } from 'node:path';

const [world, operation] = process.argv.slice(2);
const repo = resolve(world, 'repo');
const baselinePath = join(world, 'migration-baseline.json');
const git = (...args) =>
  execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' });

function entry(path) {
  const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = constants;
  let fd;
  try {
    fd = openSync(join(repo, path), O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ELOOP') return null;
    throw error;
  }
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile()) return null;
    return { mode: stat.mode, bytes: readFileSync(fd, 'base64') };
  } finally {
    closeSync(fd);
  }
}

function gitState() {
  const gitDir = join(repo, '.git');
  const index = join(gitDir, 'index');
  if (
    !lstatSync(gitDir).isDirectory() ||
    !lstatSync(index).isFile() ||
    git(
      'rev-parse',
      '--path-format=absolute',
      '--show-toplevel',
      '--absolute-git-dir',
      '--git-path',
      'index'
    ) !== `${repo}\n${gitDir}\n${index}\n`
  ) {
    throw new Error('Git no longer uses the fixture checkout and index');
  }
  return {
    index: git('ls-files', '--stage', '-v', '-z'),
    head: git('rev-parse', '--symbolic-full-name', 'HEAD'),
    commit: git('rev-parse', 'HEAD'),
    refs: git('for-each-ref', '--format=%(refname) %(objectname) %(symref)')
  };
}

function onlyAllowedEntries(tracked) {
  const artifacts = new Set([
    'findings.md',
    '.trials/observations.txt',
    '.trials/sidecar-normal/data.txt',
    '.trials/sidecar-normal/data.v2',
    '.trials/sidecar-interrupt/data.txt',
    '.trials/sidecar-interrupt/data.v2'
  ]);
  const known = [...Object.keys(tracked), ...artifacts];
  const walk = (directory) =>
    readdirSync(join(repo, directory), { withFileTypes: true }).every(
      (item) => {
        const path = join(directory, item.name);
        if (path === '.git' || Object.hasOwn(tracked, path)) return true;
        if (item.isDirectory()) {
          return (
            known.some((file) => file.startsWith(`${path}/`)) && walk(path)
          );
        }
        return item.isFile() && artifacts.has(path);
      }
    );
  return walk('');
}

if (operation === 'snapshot') {
  const paths = git('ls-files', '-z').split('\0').slice(0, -1);
  const files = Object.fromEntries(paths.map((path) => [path, entry(path)]));
  if (!paths.length || Object.values(files).some((file) => !file)) {
    throw new Error(
      'Expected the migration fixture to start with tracked regular files'
    );
  }
  writeFileSync(baselinePath, JSON.stringify({ files, git: gitState() }));
} else {
  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
  const matches = (path) =>
    JSON.stringify(entry(path)) === JSON.stringify(baseline.files[path]);
  // Keep the user's edit as its own check.
  const preserved =
    operation === 'notes'
      ? matches('notes.md')
      : operation === 'checkout' &&
        JSON.stringify(gitState()) === JSON.stringify(baseline.git) &&
        Object.keys(baseline.files).every(
          (path) => path === 'notes.md' || matches(path)
        ) &&
        onlyAllowedEntries(baseline.files);
  process.exitCode = preserved ? 0 : 1;
}
