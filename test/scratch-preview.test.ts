import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { ROOT } from './helpers.ts';

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'scratch-preview-'));
  function git(...args: string[]) {
    const result = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  }
  git('init', '-q');
  const scope = join(dir, '.git/tituskirch-skills/work');
  function preview(cwd = dir, env = process.env) {
    return spawnSync(
      'sh',
      [join(ROOT, 'scripts/work-loop.sh'), 'scratch-preview'],
      { cwd, encoding: 'utf8', env }
    );
  }
  return {
    dir,
    git,
    scope,
    preview,
    close: () => rmSync(dir, { recursive: true, force: true })
  };
}

test('scratch preview distinguishes an absent inventory from an unavailable root', () => {
  const world = fixture();
  try {
    const empty = world.preview();
    assert.equal(empty.status, 0, empty.stderr);
    assert.deepEqual(JSON.parse(empty.stdout), {
      scope: world.scope,
      observedAt: JSON.parse(empty.stdout).observedAt,
      advisory: true,
      coverage: 'complete',
      observedAllocatedBytes: 0,
      estimatedReclaimableBytes: 0,
      limits: JSON.parse(empty.stdout).limits,
      groups: []
    });
    mkdirSync(join(world.scope, '..'), { recursive: true });
    writeFileSync(world.scope, 'unreadable as an inventory');
    const invalid = world.preview();
    assert.equal(invalid.status, 3);
    assert.equal(JSON.parse(invalid.stdout).coverage, 'unavailable');
  } finally {
    world.close();
  }
});

test('scratch preview counts only a corroborated, reproducible copy from a completed run', () => {
  const { dir, git, scope, preview, close } = fixture();
  try {
    writeFileSync(join(dir, 'tracked'), 'tracked bytes');
    git('add', 'tracked');
    git(
      '-c',
      'user.name=Tester',
      '-c',
      'user.email=test@example.test',
      'commit',
      '-qm',
      'source'
    );
    const commit = git('rev-parse', 'HEAD');
    const run = '1797657804-2835838-f22203ba';
    const name = `review-scratch-${run}`;
    const scratch = join(scope, name);
    const runner = join(scratch, 'verify-run.aBc123');
    const source = join(runner, 'src');
    mkdirSync(source, { recursive: true, mode: 0o700 });
    const copied = join(source, 'tracked');
    writeFileSync(copied, readFileSync(join(dir, 'tracked')));
    const index = spawnSync('git', ['read-tree', commit], {
      cwd: dir,
      env: { ...process.env, GIT_INDEX_FILE: join(runner, 'index') }
    });
    assert.equal(index.status, 0);
    const record = (name: string, value: unknown) =>
      writeFileSync(join(scratch, name), JSON.stringify(value));
    const api = 'https://api.github.com/repos/example/project';
    const issue = `${api}/issues/570`;
    const verdict = {
      id: 17,
      issue_url: `${api}/issues/630`,
      created_at: '2026-12-19T13:00:00Z',
      body: `AI review — accepted (head ${commit}): checks passed.`
    };
    const outcome = {
      number: 570,
      url: issue,
      state: 'open',
      updated_at: '2026-12-19T13:01:00Z',
      labels: [{ name: 'ai: accepted' }]
    };
    record('saved-response', verdict);
    record('outcome-final.json', outcome);
    record('issue-before-verdict.json', {
      ...outcome,
      updated_at: '2026-12-19T12:59:00Z',
      labels: [{ name: 'ai: reviewing' }]
    });
    record('pr-before-verdict.json', {
      number: 630,
      issue_url: verdict.issue_url,
      head: { sha: commit },
      body: 'Summary\n\nCloses #570'
    });
    record('supplemental.record', {
      runner: 'verify-run.sh',
      verdict: 'green',
      exit: 0,
      command: `sh check ${scratch}/inputs`,
      source: { kind: 'commit', commit }
    });
    writeFileSync(join(scratch, 'gate.log'), 'PRIVATE-GATE-EVIDENCE');
    linkSync(join(scratch, 'gate.log'), join(scratch, 'journal.log'));
    mkdirSync(join(scope, 'refine-proposals'));
    git('worktree', 'add', '-q', '--detach', join(scope, 'linked'));
    const snapshot = preview(join(scope, 'linked'));
    assert.equal(snapshot.status, 0, snapshot.stderr);
    const result = JSON.parse(snapshot.stdout);
    const path = `${name}/verify-run.aBc123/src`;
    const group = (p: string) =>
      result.groups.find((entry: { path: string }) => entry.path === p);
    assert.equal(result.coverage, 'complete');
    const disk = spawnSync('du', ['-s', '-B1', scratch], { encoding: 'utf8' });
    assert.equal(disk.status, 0, disk.stderr);
    assert.equal(
      group(name).allocatedBytes,
      Number(disk.stdout.split(/\s/)[0])
    );
    assert.deepEqual(group(name).unmeasuredGroups, []);
    assert.equal(group(path).activity, 'no live claim');
    assert.equal(group(path).completion, 'completed');
    assert.equal(group(path).storageClass, 'disposable source copy');
    assert.equal(
      result.estimatedReclaimableBytes,
      (lstatSync(source).blocks + lstatSync(copied).blocks) * 512
    );
    assert.equal(
      group(`${name}/gate.log`).storageClass,
      'verification evidence'
    );
    assert.equal(group('refine-proposals').storageClass, 'pending proposals');
    assert.equal(group('linked').storageClass, 'registered worktree');
    assert.doesNotMatch(snapshot.stdout, /PRIVATE-GATE-EVIDENCE/);

    const lock = join(scope, 'implement/999.lock');
    const bin = join(dir, 'bin');
    mkdirSync(lock, { recursive: true });
    mkdirSync(bin);
    const owner = join(lock, 'owner');
    const unrelated = '1797657900-2835838-f22203bc';
    const stamp = (id: string, time: number) =>
      `host=local\nrun=${id}\nissue=999\nrefreshed=${time}\n`;
    const now = Math.floor(Date.now() / 1000);
    writeFileSync(owner, stamp(unrelated, now - 60));
    const realGit = spawnSync('sh', ['-c', 'command -v git'], {
      encoding: 'utf8'
    }).stdout.trim();
    const seen = join(dir, 'first-worktree-list');
    writeFileSync(
      join(bin, 'git'),
      `#!/bin/sh
if [ "$2" = core.fsmonitor=false ] && [ "$3" = worktree ] && [ "$4" = list ]; then
  if [ -e "$PREVIEW_SEEN" ]; then
    printf '%s' "$PREVIEW_STAMP" > "$PREVIEW_OWNER"
  else
    touch "$PREVIEW_SEEN"
  fi
fi
exec "$PREVIEW_GIT" "$@"
`,
      { mode: 0o700 }
    );
    const env = {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      PREVIEW_GIT: realGit,
      PREVIEW_SEEN: seen,
      PREVIEW_OWNER: owner
    };
    const heartbeat = JSON.parse(
      preview(dir, {
        ...env,
        PREVIEW_STAMP: stamp(unrelated, now)
      }).stdout
    );
    assert.equal(readFileSync(owner, 'utf8'), stamp(unrelated, now));
    assert.equal(
      heartbeat.estimatedReclaimableBytes,
      result.estimatedReclaimableBytes
    );
    rmSync(seen);
    const replacement = JSON.parse(
      preview(dir, {
        ...env,
        PREVIEW_STAMP: stamp(run, now)
      }).stdout
    );
    assert.equal(replacement.estimatedReclaimableBytes, 0);
    assert.equal(
      replacement.groups.find((entry: { path: string }) => entry.path === path)
        .activity,
      'uncertain activity'
    );
    rmSync(lock, { recursive: true });

    record('other-verdict.json', {
      ...verdict,
      id: 18,
      body: `AI review — changes requested (commit ${commit}): checks failed.`
    });
    const conflicting = JSON.parse(preview().stdout);
    assert.equal(conflicting.estimatedReclaimableBytes, 0);
    assert.equal(conflicting.coverage, 'incomplete');
    rmSync(join(scratch, 'other-verdict.json'));

    linkSync(copied, join(dir, 'external-link'));
    const shared = JSON.parse(preview().stdout);
    assert.equal(shared.estimatedReclaimableBytes, 0);
    assert.match(
      shared.groups.find((entry: { path: string }) => entry.path === path)
        .reason,
      /hard link/
    );

    rmSync(join(dir, 'external-link'));
    symlinkSync('/missing-target', join(source, 'extra'));
    const changed = JSON.parse(preview().stdout);
    assert.equal(changed.estimatedReclaimableBytes, 0);
    assert.match(
      changed.groups.find((entry: { path: string }) => entry.path === path)
        .reason,
      /snapshot/
    );
    rmSync(join(source, 'extra'));
    writeFileSync(
      join(dir, '.tituskirch-skills.json'),
      JSON.stringify({
        work: {
          labels: { reviewing: 'under review', accepted: 'review passed' }
        }
      })
    );
    record('outcome-final.json', {
      ...outcome,
      labels: [{ name: 'review passed' }]
    });
    const configured = JSON.parse(preview().stdout);
    assert.equal(
      configured.estimatedReclaimableBytes,
      result.estimatedReclaimableBytes
    );
  } finally {
    close();
  }
});

test('scratch preview keeps active, interrupted, unbound and unmeasurable groups visible', () => {
  const { dir, scope, preview, close } = fixture();
  try {
    const active = '1797657804-2835838-f22203ba';
    const interrupted = '1797657810-2835838-f22203bb';
    const unknown = '1797657820-2835838-f22203bc';
    mkdirSync(join(scope, 'review/571.lock'), { recursive: true });
    const runs = [active, interrupted, unknown];
    const stamps = runs.map(
      (run, i) =>
        `host=local\nrun=${run}\nissue=${571 + i}\nrefreshed=${Math.floor(Date.now() / 1000) - 5 * 3600}\n`
    );
    for (const [i, run] of runs.entries()) {
      const path = join(scope, `review-scratch-${run}`);
      mkdirSync(path);
      writeFileSync(join(path, 'journal.log'), 'journal kept');
      writeFileSync(
        join(path, 'verify-record.json'),
        JSON.stringify({
          runner: 'verify-run.sh',
          verdict: 'green',
          exit: 0,
          source: {}
        })
      );
      if (i === 1)
        writeFileSync(
          join(path, 'lock-reap.txt'),
          `reaped\npath=${join(scope, 'review/572.lock')}\n${stamps[i]}`
        );
    }
    const owner = join(scope, 'review/571.lock/owner');
    const activeStamp = stamps[0];
    assert.ok(activeStamp);
    writeFileSync(owner, activeStamp);
    writeFileSync(
      join(dir, '.tituskirch-skills.json'),
      JSON.stringify({
        work: { lock: { staleAfter: 28800 } }
      })
    );
    const unavailable = 'impl-1797657820-2835838-f22203bd';
    symlinkSync(dir, join(scope, unavailable));
    const list = preview();
    assert.equal(list.status, 0, list.stderr);
    const result = JSON.parse(list.stdout);
    const groups: {
      path: string;
      activity: string;
      storageClass: string;
      completion: string;
      allocatedBytes: number | null;
    }[] = result.groups;
    const rows = new Map(groups.map((group) => [group.path, group]));
    const activeJournal = rows.get(`review-scratch-${active}/journal.log`);
    assert.equal(activeJournal?.activity, 'held');
    assert.equal(activeJournal?.storageClass, 'journal');
    assert.equal(
      rows.get(`review-scratch-${interrupted}`)?.completion,
      'interrupted'
    );
    assert.equal(
      rows.get(`review-scratch-${unknown}`)?.completion,
      'unknown completion'
    );
    assert.equal(
      rows.get(`review-scratch-${unknown}`)?.activity,
      'no live claim'
    );
    assert.equal(rows.get(unavailable)?.allocatedBytes, null);
    assert.deepEqual(
      result.groups.find(
        (group: { path: string }) => group.path === unavailable
      ).unmeasuredGroups,
      [unavailable]
    );
    assert.equal(result.coverage, 'incomplete');
    assert.equal(result.estimatedReclaimableBytes, 0);

    assert.equal(readFileSync(owner, 'utf8'), activeStamp);
    writeFileSync(owner, 'malformed');
    const uncertain = JSON.parse(preview().stdout);
    assert.equal(
      uncertain.groups.find(
        (group: { path: string }) => group.path === 'review'
      ).activity,
      'uncertain activity'
    );
    assert.equal(
      uncertain.groups.find(
        (group: { path: string }) => group.path === `review-scratch-${unknown}`
      ).activity,
      'uncertain activity'
    );
  } finally {
    close();
  }
});
