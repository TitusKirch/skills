import { execFileSync } from 'node:child_process';

function git(...args: string[]) {
  return execFileSync('git', ['--no-replace-objects', ...args], {
    encoding: 'utf8',
    env: { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: '' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
}

function inventory(revision: string) {
  const commit = git(
    'rev-parse',
    '--verify',
    '--end-of-options',
    `${revision}^{commit}`
  ).trim();
  const totals = {
    commit,
    skills: 0,
    skillsWithFixtures: 0,
    cases: 0,
    runnable: 0,
    setupOnly: 0,
    decision: 0
  };
  const skills = new Set<string>();
  const caseFiles: string[] = [];

  for (const entry of git(
    'ls-tree',
    '-rzt',
    '--full-tree',
    commit,
    '--',
    'skills/'
  ).split('\0')) {
    const tab = entry.indexOf('\t');
    const path = entry.slice(tab + 1);
    const skill = /^skills\/[^/]+\/[^/]+\/SKILL\.md$/.test(path);
    if (!skill && !/^skills\/[^/]+\/[^/]+\/evals\/evals\.json$/.test(path))
      continue;

    const [mode, , blob] = entry.slice(0, tab).split(' ');
    try {
      if ((mode !== '100644' && mode !== '100755') || !blob)
        throw new Error('expected a regular tracked file');
      const text = git('cat-file', 'blob', blob);
      if (skill) {
        skills.add(path.slice(0, -'/SKILL.md'.length));
        continue;
      }

      caseFiles.push(path);
      const data: unknown = JSON.parse(text);
      if (
        !data ||
        typeof data !== 'object' ||
        !('evals' in data) ||
        !Array.isArray(data.evals)
      )
        throw new Error('expected an evals array');
      let hasFixture = false;
      for (const [index, item] of data.evals.entries()) {
        if (!item || typeof item !== 'object' || Array.isArray(item))
          throw new Error(`case ${index + 1} must be an object`);
        for (const field of ['fixture', 'setup']) {
          const value: unknown = item[field];
          if (
            value != null &&
            (typeof value !== 'string' || value.trim() === '')
          )
            throw new Error(`case ${index + 1} has an invalid ${field}`);
        }
        totals.cases++;
        if (item.fixture != null) {
          totals.runnable++;
          hasFixture = true;
        } else if (item.setup != null) {
          totals.setupOnly++;
        } else {
          totals.decision++;
        }
      }
      if (hasFixture) totals.skillsWithFixtures++;
    } catch (error) {
      throw new Error(
        `${path} at ${commit}: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }
  for (const path of caseFiles) {
    if (!skills.has(path.slice(0, -'/evals/evals.json'.length)))
      throw new Error(`${path} at ${commit}: missing tracked SKILL.md`);
  }
  totals.skills = skills.size;
  return totals;
}

try {
  const [, , revision, ...extra] = process.argv;
  if (!revision || extra.length)
    throw new Error('Usage: node scripts/eval-inventory.ts <revision>');
  console.log(JSON.stringify(inventory(revision), null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
