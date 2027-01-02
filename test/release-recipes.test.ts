// The release skill's "what has landed since the last release?" recipe, run as printed.
//
// It decides whether a missing release pull request is the expected silence of a window
// full of chores or a release that should exist. Read from the nearest tag, a checkpoint
// tag on the release branch hid a feature commit; so the recipe is cut out of the reference
// between its markers and run against the cases that go wrong.

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { ROOT } from './helpers.ts';

const text = readFileSync(
  join(ROOT, 'skills/repo/release/REFERENCE.md'),
  'utf8'
);
const from = text.indexOf('# release-window:begin');
const to = text.indexOf('# release-window:end');
assert.ok(
  from !== -1 && to > from,
  'the release window recipe lost its markers'
);
const recipe = text.slice(from, to);

/** A remote and a clone of it; `build` makes the history on the remote's `main`. */
function world<T>(
  build: (git: (...args: string[]) => string, dir: string) => void,
  use: (clone: string, remote: string) => T
): T {
  const root = mkdtempSync(join(tmpdir(), 'release-window-'));
  try {
    const seed = join(root, 'seed');
    const remote = join(root, 'remote.git');
    const clone = join(root, 'clone');
    execFileSync('git', ['init', '-q', '-b', 'main', seed]);
    const git = (...args: string[]) =>
      execFileSync(
        'git',
        [
          '-c',
          'user.name=t',
          '-c',
          'user.email=t@example.invalid',
          '-c',
          'tag.gpgsign=false',
          ...args
        ],
        {
          cwd: seed,
          encoding: 'utf8'
        }
      );
    build(git, seed);
    execFileSync('git', ['clone', '-q', '--bare', seed, remote]);
    execFileSync('git', ['clone', '-q', remote, clone]);
    return use(clone, remote);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const commit = (
  git: (...args: string[]) => string,
  dir: string,
  subject: string,
  manifest?: string,
  path = '.'
) => {
  if (manifest !== undefined)
    writeFileSync(join(dir, '.release-please-manifest.json'), manifest);
  mkdirSync(join(dir, path), { recursive: true });
  writeFileSync(join(dir, path, 'log.txt'), `${subject}\n`, { flag: 'a' });
  git('add', '-A');
  git('commit', '-qm', subject);
};

const window = (cwd: string, set = '') =>
  spawnSync('bash', ['-c', `remote=origin base=main ${set}\n${recipe}`], {
    cwd,
    encoding: 'utf8'
  });

describe('the release window starts at the last release, not at the nearest tag', () => {
  it('a checkpoint tag after the release does not hide the feature it sits on', () => {
    world(
      (git, dir) => {
        commit(git, dir, 'chore(main): release 0.29.0', '{ ".": "0.29.0" }');
        git('tag', 'v0.29.0');
        commit(git, dir, 'feat: add the thing');
        git('tag', 'internal-checkpoint');
      },
      (clone) => {
        const out = window(clone);
        assert.equal(out.status, 0, out.stderr);
        assert.deepEqual(out.stdout.trim().split('\n'), [
          'feat: add the thing'
        ]);
      }
    );
  });

  it('right after a release the window is empty', () => {
    world(
      (git, dir) => {
        commit(git, dir, 'feat: first');
        commit(git, dir, 'chore(main): release 1.2.0', '{ ".": "1.2.0" }');
        git('tag', 'v1.2.0');
      },
      (clone) => {
        const out = window(clone);
        assert.equal(out.status, 0, out.stderr);
        assert.equal(out.stdout.trim(), '');
      }
    );
  });

  it('a component tag carries the version too', () => {
    world(
      (git, dir) => {
        commit(
          git,
          dir,
          'chore(main): release skills 2.0.0',
          '{ ".": "2.0.0" }'
        );
        git('tag', 'skills-v2.0.0');
        commit(git, dir, 'fix: after');
      },
      (clone) =>
        assert.deepEqual(window(clone).stdout.trim().split('\n'), [
          'fix: after'
        ])
    );
  });

  it('a repo that never released shows its whole history', () => {
    world(
      (git, dir) => {
        commit(git, dir, 'feat: first');
        commit(git, dir, 'feat: second', '{ ".": "0.1.0" }');
      },
      (clone) => {
        const out = window(clone);
        assert.equal(out.status, 0, out.stderr);
        assert.deepEqual(out.stdout.trim().split('\n'), [
          'feat: second',
          'feat: first'
        ]);
      }
    );
  });

  it('a release whose tag is on the remote and not in the checkout stops the reading', () => {
    world(
      (git, dir) => {
        commit(git, dir, 'chore(main): release 0.29.0', '{ ".": "0.29.0" }');
        git('tag', 'v0.29.0');
        commit(git, dir, 'feat: add the thing');
      },
      (clone) => {
        execFileSync('git', ['tag', '-d', 'v0.29.0'], { cwd: clone });
        const out = window(clone);
        assert.equal(out.status, 1, out.stdout);
        assert.match(out.stderr, /tagged on the remote but not here/);
        assert.equal(out.stdout, '');
      }
    );
  });

  it('a shallow checkout stops the reading', () => {
    world(
      (git, dir) => {
        commit(git, dir, 'chore(main): release 0.29.0', '{ ".": "0.29.0" }');
        git('tag', 'v0.29.0');
        commit(git, dir, 'feat: add the thing');
      },
      (_clone, remote) => {
        const shallow = mkdtempSync(join(tmpdir(), 'release-shallow-'));
        try {
          execFileSync('git', [
            'clone',
            '-q',
            '--depth=1',
            `file://${remote}`,
            shallow
          ]);
          const out = window(shallow);
          assert.equal(out.status, 1, out.stdout);
          assert.match(out.stderr, /shallow/);
        } finally {
          rmSync(shallow, { recursive: true, force: true });
        }
      }
    );
  });
});

describe('with several packages the release tag is the one of the package itself', () => {
  /** Two packages at 1.0.0, a fix to `api` between their releases. */
  const two = <T>(api: string | undefined, use: (clone: string) => T): T =>
    world((git, dir) => {
      const manifest = '{ "api": "1.0.0", "web": "1.0.0" }';
      commit(git, dir, 'chore(main): release api 1.0.0', manifest);
      if (api) git('tag', api);
      commit(git, dir, 'fix(api): retry exports', undefined, 'api');
      git('tag', 'web-v1.0.0');
    }, use);

  it('another package at the same version does not end the window', () => {
    two('api-v1.0.0', (clone) => {
      const api = window(clone, 'package=api component=api-v');
      assert.equal(api.status, 0, api.stderr);
      assert.equal(api.stdout.trim(), 'fix(api): retry exports');
      const web = window(clone, 'package=web component=web-v');
      assert.equal(web.status, 0, web.stderr);
      assert.equal(web.stdout, '');
    });
  });

  it('a tag without a component, or without the v, is found too', () => {
    for (const [tag, component] of [
      ['v1.0.0', 'v'],
      ['1.0.0', '']
    ])
      two(tag, (clone) => {
        const api = window(clone, `package=api component=${component}`);
        assert.equal(api.status, 0, api.stderr);
        assert.equal(api.stdout.trim(), 'fix(api): retry exports');
      });
  });

  it('its tag on the remote alone stops the reading, and no component is guessed', () => {
    two('api-v1.0.0', (clone) => {
      execFileSync('git', ['tag', '-d', 'api-v1.0.0'], { cwd: clone });
      const api = window(clone, 'package=api component=api-v');
      assert.equal(api.status, 1, api.stdout);
      assert.equal(api.stdout, '');
      assert.match(api.stderr, /not here as api-v1\.0\.0/);
      const unnamed = window(clone, 'package=api');
      assert.notEqual(unnamed.status, 0);
      assert.equal(unnamed.stdout, '');
      assert.match(unnamed.stderr, /component.*is not set/);
    });
  });

  it('the window holds the commits of its own path, tagged or not', () => {
    const manifest = '{ ".": "1.0.0", "api": "1.0.0", "web": "1.0.0" }';
    for (const tagged of [true, false])
      world(
        (git, dir) => {
          commit(git, dir, 'chore: release main', manifest);
          if (tagged)
            for (const tag of ['v1.0.0', 'api-v1.0.0', 'web-v1.0.0'])
              git('tag', tag);
          commit(git, dir, 'feat: add pagination', undefined, 'api');
          commit(git, dir, 'feat: add a site map', undefined, 'website');
          git('checkout', '-q', '-b', 'topic');
          commit(git, dir, 'fix: retry uploads', undefined, 'web');
          git('checkout', '-q', 'main');
          // A merge whose title is the pull request's is read too.
          git('merge', '-q', '--no-ff', '-m', 'fix: uploads', 'topic');
          // One of another package, cut before that, is not.
          git('checkout', '-q', '-b', 'pages', 'topic~1');
          commit(git, dir, 'feat: page the list', undefined, 'api');
          git('checkout', '-q', 'main');
          git('merge', '-q', '--no-ff', '-m', 'feat: pages', 'pages');
        },
        (clone) => {
          const read = (set: string, cwd = clone) => {
            const out = window(cwd, set);
            assert.equal(out.status, 0, out.stderr);
            return out.stdout.trim().split('\n').sort();
          };
          const web = ['fix: retry uploads', 'fix: uploads'];
          const at = 'package=web component=web-v';
          assert.deepEqual(read(at), web);
          assert.deepEqual(read(at, join(clone, 'api')), web);
          assert.deepEqual(read('package=api component=api-v'), [
            'feat: add pagination',
            'feat: page the list',
            'feat: pages'
          ]);
          // The root package carries the whole range.
          assert.deepEqual(read('package=. component=v'), [
            ...(tagged ? [] : ['chore: release main']),
            'feat: add a site map',
            'feat: add pagination',
            'feat: page the list',
            'feat: pages',
            ...web
          ]);
        }
      );
  });

  it('a package the manifest does not hold yet is read by its path too', () => {
    world(
      (git, dir) => {
        commit(git, dir, 'feat: old', '{ "api": "1.0.0" }');
        commit(git, dir, 'feat: add the cli', undefined, 'cli');
      },
      (clone) =>
        assert.equal(
          window(clone, 'package=cli component=cli-v').stdout.trim(),
          'feat: add the cli'
        )
    );
  });

  it('the only package is read by its path too, as release-please reads it', () => {
    world(
      (git, dir) => {
        commit(git, dir, 'chore: release main', '{ "web": "1.0.0" }');
        git('tag', 'web-v1.0.0');
        commit(git, dir, 'fix: outside of web');
        commit(git, dir, 'fix: in web', undefined, 'web');
      },
      (clone) =>
        assert.equal(window(clone, 'package=web').stdout.trim(), 'fix: in web')
    );
  });

  it('a release from before the tags carried a component is read and named', () => {
    world(
      (git, dir) => {
        commit(git, dir, 'chore(main): release 1.0.0', '{ ".": "1.0.0" }');
        git('tag', 'v1.0.0');
        // The same version under the new name, on a maintenance branch.
        git('checkout', '-q', '-b', 'maintenance');
        commit(git, dir, 'fix: backport');
        git('tag', 'api-v1.0.0');
        git('checkout', '-q', 'main');
        commit(git, dir, 'feat: add web', '{ ".": "1.0.0", "web": "0.1.0" }');
      },
      (clone) => {
        const out = window(clone, 'package=. component=api-v');
        assert.equal(out.status, 0, out.stderr);
        assert.equal(out.stdout.trim(), 'feat: add web');
        assert.match(
          out.stderr,
          /no tag api-v1\.0\.0 on main: read from v1\.0\.0/
        );
      }
    );
  });

  it('a single package needs no component, whatever its tags are called', () => {
    for (const [older, release] of [
      [undefined, ['1.0.0', 'v1.0.0']],
      ['v1.0.0', ['web-v1.0.0']]
    ] as const)
      world(
        (git, dir) => {
          commit(git, dir, 'feat: shipped');
          if (older) git('tag', older);
          commit(git, dir, 'chore(main): release 1.0.0', '{ ".": "1.0.0" }');
          for (const tag of release) git('tag', tag);
          commit(git, dir, 'fix: after');
        },
        (clone) => {
          const out = window(clone);
          assert.equal(out.status, 0, out.stderr);
          assert.equal(out.stdout.trim(), 'fix: after');
        }
      );
  });
});

describe('a promotion that just merged is in the release window', () => {
  it("once step 1's fetch has run again", () => {
    world(
      (git, dir) => {
        commit(git, dir, 'chore(main): release 1.0.0', '{ ".": "1.0.0" }');
        git('tag', 'v1.0.0');
        git('checkout', '-q', '-b', 'dev');
        commit(git, dir, 'feat: add export');
        git('checkout', '-q', 'main');
      },
      (clone, remote) => {
        // The forge merges: the branch moves there, and this checkout does not hear of it.
        execFileSync('git', ['update-ref', 'refs/heads/main', 'dev'], {
          cwd: remote
        });
        assert.equal(window(clone).stdout, '');
        const fetch = text.match(
          /^release_recheck && git fetch --prune .*$/m
        )?.[0];
        assert.ok(fetch, 'the fetch recipe is gone');
        execFileSync(
          'sh',
          ['-c', `remote=origin\nrelease_recheck() { :; }\n${fetch}`],
          { cwd: clone, stdio: 'pipe' }
        );
        assert.equal(window(clone).stdout.trim(), 'feat: add export');
      }
    );
    const skill = readFileSync(
      join(ROOT, 'skills/repo/release/SKILL.md'),
      'utf8'
    );
    assert.match(
      skill,
      /After a promotion into the release branch, run step 1's fetch again/
    );
  });
});

const cut = (begin: string, end: string) => {
  const from = text.indexOf(begin);
  const to = text.indexOf(end);
  assert.ok(from !== -1 && to > from, `the recipe lost its markers: ${begin}`);
  return text.slice(from, to);
};
const syncPlan = cut('# release-sync:begin', '# release-sync:end');
const syncPush = cut('# release-sync-push:begin', '# release-sync-push:end');

const observer = () => cut('# observe:begin', '# observe:end');
const hostEvents = `
record() { echo "$(date +%s) $*" >>"$dir/events"; }
subscribe() {
  record "watch $*"
  if [ "$shared" != yes ]; then owned=mine; fi
  if [ "$1" = discovery ] && [ "$arrival" = 1000 ]; then echo ready > "$dir/during"; fi
  coverage=$support
}
receive() {
  record "wait $1"
  case $signal in
    lost) return 1 ;;
    stop) exit 1 ;;
  esac
  arrival=\${refresh:-$arrival}
  now=$(date +%s)
  sleep "$(((arrival < $1 ? arrival : $1) - now))"
}
unsubscribe() { record "remove $1"; }
`;

describe('release discovery', () => {
  const discover = (arrival: number, list: string, extra = {}) => {
    const dir = mkdtempSync(join(tmpdir(), 'release-discovery-'));
    try {
      const out = spawnSync(
        'sh',
        [
          '-c',
          `
date() { cat "$dir/clock"; }
sleep() { echo $(($(date +%s) + $1)) > "$dir/clock"; }
echo 1000 > "$dir/clock"
${hostEvents}
gh() {
  if [ "$4" = user ]; then
    if [ -n "$repositoryDelay" ]; then record actor; fi
    sleep "\${recheck:-0}"
    echo "$actor_id"
    return
  fi
  record "list $*"
  case " $* " in
    *" --slurp "*) echo 'unknown flag: --slurp' >&2; return 1 ;;
    *" --paginate "*) ;;
    *) return 1 ;;
  esac
  if [ "$(date +%s)" -lt "$arrival" ] || { [ "$arrival" = 1000 ] && [ ! -f "$dir/during" ] && [ "$events" = yes ]; }; then
    echo '[]'
  else
    printf '%s\\n' "$list"
    return "\${listStatus:-0}"
  fi
}
actor_id=42
release_recheck() { sleep "\${repositoryDelay:-0}"; }
${cut('wait_recheck() {', 'release_push() {')}
managed() {
  if [ -n "$recheck" ]; then record managed; fi
  [ "$1" = 7 ] || return 1
  if [ "$target" = missing ]; then return 1; fi
  if [ "$target" = stale ] && [ "$(date +%s)" -lt 1020 ]; then return 2; fi
}
${observer()}
${cut('# discovery:begin', '# discovery:end')}
find_release`
        ],
        {
          encoding: 'utf8',
          timeout: 3000,
          env: {
            ...process.env,
            dir,
            list,
            arrival: String(arrival),
            timeout: '90',
            events: 'yes',
            support: 'full',
            host: 'github.com',
            repository: 'example/project',
            repo_id: '1',
            qualified: 'github.com/example/project',
            base: 'main',
            prefix: 'bumpthis/release/main',
            tool: 'bumpthis',
            ...extra
          }
        }
      );
      return {
        ...out,
        calls: readFileSync(join(dir, 'events'), 'utf8').trim().split('\n')
      };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  const pr = {
    number: 7,
    head: { ref: 'bumpthis/release/main', repo: { id: 1 } },
    base: { ref: 'main', repo: { id: 1 } }
  };
  const pageStream = (...pages: unknown[][]) =>
    pages.map((page) => JSON.stringify(page)).join('\n');

  it('finds a later page with gh 2.46 and no watch support', () => {
    const out = discover(1000, pageStream([], [pr]), { events: 'no' });
    assert.equal(out.status, 0, out.stderr);
    assert.equal(out.stdout.trim(), '7');
  });

  it('rejects matches on separate pages before checking either PR', () => {
    const out = discover(1000, pageStream([pr], [{ ...pr, number: 8 }]), {
      events: 'no',
      recheck: '0'
    });
    assert.equal(out.status, 1);
    assert.match(out.stderr, /ambiguous release PRs/);
    assert.equal(out.stdout, '');
    assert.equal(out.calls.length, 1);
  });

  it('discards a matching page when gh fails before completing the list', () => {
    const out = discover(1000, pageStream([pr]), {
      events: 'no',
      recheck: '0',
      listStatus: '1'
    });
    assert.equal(out.status, 1);
    assert.equal(out.stdout, '');
    assert.doesNotMatch(out.stderr, /pending/);
    assert.equal(out.calls.length, 1);
    assert.match(out.calls[0]!, / list /);
  });

  it('separates absence from incomplete discovery', () => {
    for (const list of ['', 'bad', pageStream([{}])]) {
      const out = discover(1000, list);
      assert.equal(out.status, 1, out.stderr);
      assert.equal(out.stdout, '');
      assert.equal(out.calls.length, 3, list);
      assert.doesNotMatch(out.stderr, /pending/);
    }
    const manual = discover(1000, '[]', {
      events: 'no',
      wake: 'no',
      deadline: '1011'
    });
    assert.match(manual.stderr, /Manual check at 1011/);
    assert.equal(manual.status, 1);
    const cli = discover(1030, pageStream([pr]), { events: 'no' });
    assert.equal(cli.status, 0, cli.stderr);
    assert.deepEqual(
      cli.calls.map((row) => row.split(' ')[0]),
      ['1000', '1020', '1040']
    );
  });

  it('leaves discovery pending if repository verification uses the last second', () => {
    const out = discover(1000, pageStream([pr]), {
      deadline: '1001',
      repositoryDelay: '1'
    });
    assert.equal(out.status, 1);
    assert.deepEqual(out.calls, [
      '1000 watch discovery github.com example/project main bumpthis',
      '1001 remove mine'
    ]);
    assert.match(out.stderr, /pending/);
  });

  for (const deadline of ['1001', '1002']) {
    it(`starts no further reads when revalidation consumes discovery deadline ${deadline}`, () => {
      const out = discover(1000, pageStream([pr]), {
        deadline,
        target: 'stale',
        recheck: '1'
      });
      assert.equal(out.status, 1, out.stderr);
      assert.match(out.stderr, /pending/);
      assert.deepEqual(
        out.calls
          .filter((row) => / list | managed/.test(row))
          .map((row) => row.split(' ').slice(0, 2).join(' ')),
        deadline === '1001' ? [] : ['1001 list', '1001 managed']
      );
    });
  }

  it('waits on the exact managed PR for promotion coverage without extending discovery', () => {
    const pages = pageStream([pr]);
    const stale = discover(1000, pages, {
      target: 'stale',
      deadline: '1011',
      events: 'no'
    });
    assert.equal(stale.status, 1);
    assert.equal(stale.stdout, '');
    assert.match(stale.stderr, /1011/);
    const fresh = discover(1000, pages, { target: 'stale', refresh: '1040' });
    assert.deepEqual(fresh.calls.slice(-3), [
      '1000 watch target github.com/example/project 7',
      '1000 wait 1090',
      '1040 remove mine'
    ]);
    assert.equal(fresh.stdout.trim(), '7');
    assert.equal(discover(1000, pages, { target: 'missing' }).status, 1);
  });

  it('finds a PR created during registration or later without fixed reads', () => {
    for (const at of [1000, 1055]) {
      const result = discover(
        at,
        pageStream(
          [{ ...pr, head: { ...pr.head, ref: pr.head.ref + '-old' } }],
          [pr]
        )
      );
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout.trim(), '7');
      assert.deepEqual(
        result.calls.map((row) => row.split(' ').slice(0, 2).join(' ')),
        [
          '1000 watch',
          '1000 list',
          ...(at === 1000 ? [] : ['1000 wait', '1055 list']),
          at + ' remove'
        ]
      );
      assert.match(result.calls[0]!, /example\/project main bumpthis/);
    }
  });
});

describe('promotion readiness from recorded GitHub evidence', () => {
  const identity = {
    repo: 'github.com/example/project',
    number: 7,
    headRef: 'dev',
    baseRef: 'main',
    sha: 'a'.repeat(40),
    baseSha: 'b'.repeat(40)
  };
  const gate = { name: 'CI / Gate', kind: 'check', app: 42 };
  const green = { ...gate, sha: identity.sha, state: 'success' };
  const key = ['ci.yml', 'pull_request', 84, 2, 301];
  const running = {
    ...green,
    state: 'pending',
    key,
    latest: key,
    phase: 'running',
    started: 900,
    completed: [950, 980],
    expected: 110,
    source: 'ci.yml runs 81–83'
  };
  const evidence = {
    before: identity,
    after: identity,
    summary: 'UNSTABLE',
    blockers: [] as string[],
    missing: [] as string[],
    required: [gate],
    additional: [] as (typeof gate)[],
    current: [green] as (typeof green | typeof running)[],
    summaryCause: 'Rollup still includes the superseded CI attempt'
  };

  const assess = (
    snapshots: Partial<typeof evidence>[],
    timeout = 45,
    options: Record<string, string> = {},
    now = 1000
  ) => {
    const dir = mkdtempSync(join(tmpdir(), 'promotion-evidence-'));
    try {
      writeFileSync(
        join(dir, 'snapshots'),
        snapshots.map((s) => JSON.stringify({ ...evidence, ...s })).join('\n')
      );
      writeFileSync(join(dir, 'clock'), `${now}\n`);
      writeFileSync(join(dir, 'writes'), '');
      writeFileSync(join(dir, 'events'), '');
      const out = spawnSync(
        'sh',
        [
          '-c',
          `gh() { echo "$*" >>"$dir/writes"; return 1; }
wait_recheck() { sleep "\${recheck:-0}"; [ "$changed" != "$(date +%s)" ]; }
check_snapshot() {
  record read
  sleep "\${reading:-0}"
  i=$(cat "$dir/calls" 2>/dev/null || echo 0)
  i=$((i + 1))
  printf '%s\\n' "$i" > "$dir/calls"
  sed -n "\${i}p" "$dir/snapshots"
}
date() { cat "$dir/clock"; }
sleep() { echo $(($(cat "$dir/clock") + $1)) > "$dir/clock"; }
${hostEvents}
${observer()}
${cut('# promotion-readiness:begin', '# promotion-readiness:end')}
wait_checks "\${kind:-promotion}" || exit 1
printf '%s\\n' 'request confirmation'`
        ],
        {
          encoding: 'utf8',
          env: {
            ...process.env,
            dir,
            ...options,
            qualified: identity.repo,
            n: String(identity.number),
            assessed: JSON.stringify(identity),
            timeout: String(timeout)
          }
        }
      );
      return {
        ...out,
        calls: readFileSync(join(dir, 'events'), 'utf8').trim().split('\n'),
        writes: readFileSync(join(dir, 'writes'), 'utf8'),
        waited: Number(readFileSync(join(dir, 'clock'), 'utf8')) - now
      };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it('reaches confirmation immediately when current evidence explains the stale rollup', () => {
    const out = assess([{}]);
    assert.equal(out.status, 0, out.stderr);
    assert.match(out.stdout, /request confirmation/);
    assert.equal(out.waited, 0);
  });

  it('reports an unexplained summary without polling', () => {
    const out = assess([{ summaryCause: '' }]);
    assert.equal(out.status, 1);
    assert.match(out.stderr, /unexplained merge summary UNSTABLE/);
    assert.equal(out.waited, 0);
  });

  const status = { name: 'External CI', kind: 'status', app: 17 };
  const codeql = { name: 'CodeQL / Analyze', kind: 'check', app: 73 };
  const analysis = { ...codeql, sha: identity.sha, state: 'success' };
  const failedAnalysis = { ...analysis, state: 'failure' };
  const pendingAnalysis = { ...analysis, state: 'pending' };
  const stopped: {
    title: string;
    snapshot: Partial<typeof evidence>;
    reason: RegExp;
  }[] = [
    {
      title: 'a failed required commit status',
      snapshot: {
        required: [gate, status],
        current: [green, { ...status, sha: identity.sha, state: 'failure' }]
      },
      reason: /External CI: failure/
    },
    {
      title: 'a separate failed analysis even while CI is pending',
      snapshot: {
        required: [gate, codeql],
        current: [{ ...green, state: 'pending' }, failedAnalysis]
      },
      reason: /CodeQL \/ Analyze: failure/
    },
    {
      title: 'a skipped mandatory job',
      snapshot: { current: [{ ...green, state: 'skipped' }] },
      reason: /CI \/ Gate: skipped/
    },
    {
      title: 'success from an older head',
      snapshot: { current: [{ ...green, sha: 'c'.repeat(40) }] },
      reason: /CI \/ Gate: missing/
    },
    {
      title: 'success from a different App',
      snapshot: { current: [{ ...green, app: 43 }] },
      reason: /CI \/ Gate: missing/
    },
    {
      title: 'a missing required review',
      snapshot: { blockers: ['required review missing'] },
      reason: /required review missing/
    },
    {
      title: 'unreadable branch protection',
      snapshot: { missing: ['classic branch protection unreadable'] },
      reason: /classic branch protection unreadable/
    }
  ];
  for (const { title, snapshot, reason } of stopped) {
    it(`stops immediately on ${title}, even with CLEAN`, () => {
      const out = assess([{ summary: 'CLEAN', ...snapshot }]);
      assert.equal(out.status, 1);
      assert.match(out.stderr, reason);
      assert.equal(out.stdout, '');
      assert.equal(out.waited, 0);
    });
  }

  const pending = { current: [{ ...green, state: 'pending' }] };

  it('requires an explicit inventory of applicable additional results', () => {
    const out = assess([{ summary: 'CLEAN', additional: undefined }]);
    assert.equal(out.status, 1);
    assert.equal(
      out.stderr.trim(),
      'insufficient\tincomplete promotion evidence'
    );
    assert.equal(out.stdout, '');
    assert.equal(out.waited, 0);
  });

  it('blocks a separate applicable analysis failure with CLEAN in either row order', () => {
    for (const current of [
      [green, failedAnalysis],
      [failedAnalysis, green]
    ]) {
      const out = assess([{ summary: 'CLEAN', additional: [codeql], current }]);
      assert.equal(out.status, 1);
      assert.equal(out.stderr.trim(), 'blocked\tCodeQL / Analyze: failure');
      assert.equal(out.stdout, '');
      assert.equal(out.waited, 0);
    }
  });

  it('blocks the applicable failure immediately while the other job is pending', () => {
    for (const [current, reason] of [
      [[...pending.current, failedAnalysis], 'CodeQL / Analyze'],
      [[{ ...green, state: 'failure' }, pendingAnalysis], 'CI / Gate']
    ] as const) {
      const out = assess([{ additional: [codeql], current: [...current] }], 5);
      assert.equal(out.status, 1);
      assert.equal(out.stderr.trim(), `blocked\t${reason}: failure`);
      assert.equal(out.stdout, '');
      assert.equal(out.waited, 0);
    }
  });

  it('polls live additional work and requires its success before confirmation', () => {
    const snapshot = {
      summary: 'CLEAN',
      additional: [codeql],
      current: [green, pendingAnalysis]
    };
    const ready = assess([
      snapshot,
      { ...snapshot, current: [green, analysis] }
    ]);
    assert.equal(ready.status, 0, ready.stderr);
    assert.match(ready.stdout, /request confirmation/);
    assert.equal(ready.waited, 20);
    const timeout = assess([snapshot], 5);
    assert.equal(timeout.status, 1);
    assert.equal(
      timeout.stderr.trim().split('\n').at(-1),
      'promotion timed out: pending\tCodeQL / Analyze'
    );
    assert.equal(timeout.stdout, '');
    assert.equal(timeout.waited, 5);
  });

  it('reports absent, stale, wrong-provider and ambiguous applicable analysis without polling', () => {
    for (const rows of [
      [],
      [{ ...analysis, sha: 'c'.repeat(40) }],
      [{ ...analysis, app: 99 }],
      [analysis, failedAnalysis]
    ]) {
      const out = assess(
        [
          {
            summary: 'CLEAN',
            additional: [codeql],
            current: [...pending.current, ...rows]
          }
        ],
        5
      );
      assert.equal(out.status, 1);
      assert.equal(
        out.stderr.trim(),
        'insufficient\tCodeQL / Analyze: missing or ambiguous current result for the required provider'
      );
      assert.equal(out.stdout, '');
      assert.equal(out.waited, 0);
    }
  });

  it('uses the bound providers and ignores stale or inapplicable rows beside proven successes', () => {
    const out = assess([
      {
        additional: [codeql],
        current: [
          green,
          analysis,
          { ...green, app: 99, state: 'failure' },
          { ...failedAnalysis, app: 99 },
          { ...failedAnalysis, sha: 'c'.repeat(40) },
          { ...failedAnalysis, name: 'Unrelated push' },
          { ...pendingAnalysis, name: 'Inapplicable job' }
        ],
        summaryCause: 'Only excluded rows account for the stale summary'
      }
    ]);
    assert.equal(out.status, 0, out.stderr);
    assert.match(out.stdout, /request confirmation/);
    assert.equal(out.waited, 0);
  });

  for (const kind of ['promotion', 'release']) {
    const watch = { kind, events: 'yes', support: 'full', arrival: '1055' };
    it(`${kind} rechecks the watched PR on delivery and rejects stale green`, () => {
      const out = assess([pending, {}], 90, watch);
      assert.equal(out.status, 0, out.stderr);
      assert.deepEqual(out.calls, [
        '1000 watch checks github.com/example/project 7',
        '1000 read',
        '1000 wait 1090',
        '1055 read',
        '1055 remove mine'
      ]);
      const rebound = assess([pending, {}], 90, { ...watch, changed: '1055' });
      assert.equal(rebound.status, 1);
      assert.equal(rebound.stdout, '');
      for (const field of ['sha', 'baseSha']) {
        const moved = assess(
          [pending, { after: { ...identity, [field]: 'e'.repeat(40) } }],
          90,
          watch
        );
        assert.equal(moved.status, 1);
        assert.match(moved.stderr, /identity changed/);
        assert.equal(moved.stdout, '');
        assert.equal(moved.writes, '');
      }
    });
  }

  it('keeps stall inspections on completion-only watches and switches to timers after loss', () => {
    const job = { ...running, started: 800, completed: [810, 830] };
    const live = { current: [job] };
    const partial = assess([live, live, {}], 90, {
      events: 'yes',
      support: 'partial',
      arrival: '1031'
    });
    assert.equal(partial.status, 0, partial.stderr);
    assert.equal(partial.waited, 31);
    assert.equal(reports(partial)[1].progress, 'suspected stall');
    const lost = assess([live, live, {}], 90, {
      events: 'yes',
      support: 'full',
      signal: 'lost'
    });
    assert.equal(lost.status, 0, lost.stderr);
    assert.equal(lost.waited, 20);
    assert.deepEqual(lost.calls.slice(-3), [
      '1000 read',
      '1020 read',
      '1020 remove mine'
    ]);
  });

  it('leaves a shared registration active on shutdown and resumes within the saved end', () => {
    const watch = {
      events: 'yes',
      support: 'full',
      signal: 'stop',
      shared: 'yes'
    };
    const stopped = assess([{ current: [running] }], 90, watch);
    assert.equal(stopped.status, 1);
    assert.deepEqual(stopped.calls.slice(-1), ['1000 wait 1090']);
    const previous = JSON.stringify(reports(stopped));
    const resumed = assess(
      [{ current: [running] }],
      90,
      { previous, wake: 'no' },
      1060
    );
    assert.equal(reports(resumed)[0].end, 1090);
    assert.equal(reports(resumed)[0].last, 980);
    const late = assess([{}], 90, { ...watch, previous }, 1091);
    assert.equal(late.status, 1);
    assert.equal(late.calls.join(''), '');
    assert.match(late.stderr, /timed out/);
  });

  it('polls a current running job until it succeeds', () => {
    const out = assess([pending, {}]);
    assert.equal(out.status, 0, out.stderr);
    assert.match(out.stdout, /request confirmation/);
    assert.equal(out.waited, 20);
  });

  const reports = (out: ReturnType<typeof assess>) =>
    out.stderr
      .split('\n')
      .filter((line) => line.startsWith('{'))
      .map((line) => JSON.parse(line));

  it('reports an overdue silent job on a timer before the deadline, even without logs', () => {
    const job = { ...running, completed: [925, 953, 980], expected: 130 };
    const out = assess(
      [
        { current: [job] },
        { current: [job] },
        { current: [{ ...job, completed: [980, 925, 953] }] },
        {}
      ],
      65
    );
    assert.equal(out.status, 0, out.stderr);
    assert.equal(out.waited, 60);
    const rows = reports(out);
    assert.deepEqual(
      rows.map((row) => row.progress),
      ['running', 'running', 'suspected stall']
    );
    assert.partialDeepStrictEqual(rows[2], {
      name: gate.name,
      sha: identity.sha,
      key,
      phase: 'running',
      elapsed: 140,
      expected: 130,
      source: running.source,
      last: 980,
      progress: 'suspected stall',
      next: 1060
    });
  });

  it('separates step progress from silence on a sibling despite reordered jobs', () => {
    const other = [...key.slice(0, -1), 302];
    const sibling = {
      ...running,
      ...codeql,
      key: other,
      latest: other,
      completed: [890, 910]
    };
    const out = assess([
      { additional: [codeql], current: [running, sibling] },
      {
        additional: [codeql],
        current: [sibling, { ...running, completed: [1012, 980, 950] }]
      },
      {}
    ]);
    assert.equal(out.status, 0, out.stderr);
    assert.equal(out.waited, 40);
    const latest = reports(out).slice(-2);
    assert.equal(
      latest.find((row) => row.name === gate.name)?.progress,
      'advancing'
    );
    assert.equal(
      latest.find((row) => row.name === codeql.name)?.progress,
      'suspected stall'
    );
  });

  it('times the queue separately and leaves missing history or step evidence unknown', () => {
    const queued = {
      ...running,
      phase: 'queued',
      started: null,
      queued: 800,
      completed: [],
      expected: 210
    };
    const out = assess(
      [
        { current: [queued] },
        { current: [queued] },
        { current: [{ ...running, started: 1030, completed: [] }] },
        {}
      ],
      75
    );
    assert.equal(out.status, 0, out.stderr);
    assert.deepEqual(
      reports(out).map((r) => [r.phase, r.elapsed, r.progress]),
      [
        ['queued', 200, 'queued'],
        ['queued', 220, 'suspected stall'],
        ['running', 10, 'advancing']
      ]
    );
    for (const job of [
      { ...running, expected: null, source: null },
      { ...running, completed: null },
      ...pending.current
    ]) {
      const result = assess([{ current: [job] }, { current: [job] }], 25);
      assert.equal(result.status, 1);
      assert.equal(result.waited, 25);
      assert.equal(reports(result).at(-1)?.progress, 'unknown');
    }
  });

  it('resets progress on rerun and excludes late events, even an old success', () => {
    const latest = ['ci.yml', 'pull_request', 84, 3, 399];
    const successor = { ...running, key: latest, latest };
    const stale = { ...running, state: 'success', latest };
    const out = assess(
      [{ current: [running] }, { current: [stale, successor] }],
      25
    );
    assert.equal(out.status, 1);
    assert.equal(out.waited, 25);
    assert.deepEqual(
      reports(out).map((r) => [r.key, r.progress]),
      [
        [key, 'running'],
        [latest, 'running']
      ]
    );
    const raced = assess([{ current: [stale] }]);
    assert.equal(raced.status, 1);
    assert.equal(raced.stdout, '');
    assert.equal(raced.waited, 0);
  });

  it('keeps the original deadline through progress and a successor, without writing', () => {
    const latest = ['ci.yml', 'pull_request', 85, 1, 401];
    const out = assess(
      [
        { current: [running] },
        { current: [{ ...running, completed: [1010] }] },
        {
          current: [
            { ...running, key: latest, latest, started: 1035, completed: [] }
          ]
        },
        {}
      ],
      600,
      { deadline: '1042' }
    );
    assert.equal(out.status, 1);
    assert.equal(out.stdout, '');
    assert.equal(out.waited, 42);
    assert.deepEqual(
      reports(out).map((r) => r.next),
      [1020, 1040, 1042]
    );
    assert.equal(out.writes, '');
  });

  it('hands off the current attempt and manual check time when the runner cannot wake', () => {
    const out = assess([{ current: [running] }, {}], 12, { wake: 'no' });
    assert.equal(out.status, 1);
    assert.equal(out.waited, 0);
    assert.equal(out.writes, '');
    assert.match(out.stderr, /no automatic (wake|alert)/i);
    assert.match(out.stderr, /manual.*1012/i);
    assert.match(out.stderr, /actions\/runs\/84\/attempts\/2\/jobs/);
    assert.equal(reports(out)[0].sha, identity.sha);
  });

  // Each manual check is its own process. Only the printed rows survive it.
  const resume = (
    checks: { at: number; job: object; saved?: string }[],
    options: Record<string, string> = {}
  ) => {
    let previous = '';
    return checks.map(({ at, job, saved }) => {
      const out = assess(
        [{ current: [{ ...running, ...job }] }],
        600,
        { wake: 'no', previous: saved ?? previous, ...options },
        at
      );
      const rows = reports(out);
      if (rows.length) previous = rows.map((r) => JSON.stringify(r)).join('\n');
      assert.equal(out.writes, '');
      assert.equal(out.status, 1);
      return { rows, row: rows[0], stderr: out.stderr };
    });
  };

  for (const kind of ['promotion', 'release'])
    for (const [phase, silent] of [
      ['running', { started: -3400, completed: [-3200, -3000], expected: 600 }],
      [
        'queued',
        {
          started: null,
          queued: -3400,
          completed: [],
          expected: 60,
          phase: 'queued'
        }
      ]
    ] as const)
      it(`reports a silent ${phase} ${kind} job on a manual recheck within the original deadline`, () => {
        const checks = resume(
          [1000, 1020, 1300, 1599, 1600].map((at) => ({ at, job: silent })),
          { kind }
        );
        assert.deepEqual(
          checks.map(({ row }) => row?.progress),
          [
            phase,
            'suspected stall',
            'suspected stall',
            'suspected stall',
            undefined
          ]
        );
        assert.deepEqual(
          checks.slice(0, 4).map(({ row }) => row.next),
          [1020, 1040, 1320, 1600]
        );
        assert.match(checks[4]!.stderr, new RegExp(`${kind} timed out`));
      });

  it('leaves a long quiet step alone while the job is within its expected time', () => {
    const job = { started: 100, completed: [110, 120], expected: 3000 };
    const checks = resume([1000, 1500].map((at) => ({ at, job })));
    assert.deepEqual(
      checks.map(({ row }) => row.progress),
      ['running', 'running']
    );
  });

  it('separates progress, gaps, reversed reads and supersession across manual rechecks', () => {
    const slow = { started: 100, completed: [200, 300], expected: 400 };
    const latest = [...key.slice(0, 3), 3, 399];
    const checks = resume([
      { at: 1000, job: slow },
      { at: 1020, job: { ...slow, completed: [200, 300, 1010] } },
      { at: 1040, job: { ...slow, completed: null } },
      { at: 1060, job: { ...slow, expected: null, source: null } },
      { at: 1080, job: slow },
      { at: 1500, job: { ...slow, completed: [200, 300, 1010] } },
      { at: 1520, job: { ...slow, key: latest, latest } },
      { at: 1540, job: { ...slow, key: latest, latest } }
    ]);
    assert.deepEqual(
      checks.map(({ row }) => [row.progress, row.last]),
      [
        ['running', 300],
        ['advancing', 1010],
        ['unknown', 1010],
        ['unknown', 1010],
        ['unknown', 1010],
        ['suspected stall', 1010],
        ['running', 300],
        ['suspected stall', 300]
      ]
    );
  });

  it('takes no progress or deadline from the rows of another request, and no unreadable ones', () => {
    const slow = { started: 100, completed: [200, 300], expected: 400 };
    const [first] = resume([{ at: 1000, job: slow }]);
    const rows = JSON.stringify(first!.row);
    const foreign = JSON.stringify({ ...first!.row, pr: 8, end: 1010 });
    const moved = JSON.stringify({ ...first!.row, sha: 'c'.repeat(40) });
    const [own, older, other, broken] = resume([
      { at: 1020, job: slow, saved: rows },
      { at: 1020, job: slow, saved: moved },
      { at: 1020, job: slow, saved: foreign },
      { at: 1020, job: slow, saved: rows.slice(0, -9) }
    ]);
    assert.deepEqual(
      [own!.row.progress, own!.row.end],
      ['suspected stall', 1600]
    );
    // A moved head drops the old progress but gains no time.
    assert.deepEqual([older!.row.progress, older!.row.end], ['running', 1600]);
    assert.deepEqual([other!.row.progress, other!.row.end], ['running', 1620]);
    assert.deepEqual(broken!.rows, []);
  });

  it('keeps an overdue job with a steady step rhythm off the stall report until it falls silent', () => {
    const steps = [58, 118, 179, 238, 297, 337, 412, 470, 531, 589];
    const snapshots = Array.from({ length: 29 }, (_, i) => ({
      current: [
        {
          ...running,
          started: 1000,
          expected: 200,
          completed: steps.filter((t) => t <= 300 + i * 20).map((t) => t + 1000)
        }
      ]
    }));
    const progress = reports(assess(snapshots, 560, {}, 1300)).map(
      (r) => r.progress
    );
    const quiet = progress.indexOf('suspected stall');
    assert.ok(progress.slice(0, 16).every((p) => p !== 'suspected stall'));
    assert.ok(quiet > 0, progress.join());
    assert.ok(progress.slice(quiet).every((p) => p === 'suspected stall'));
  });

  it('waits for managed release jobs without relying on a promotion rollup', () => {
    const release = { summary: 'UNKNOWN' };
    const out = assess([{ ...release, current: [running] }, release], 60, {
      kind: 'release'
    });
    assert.equal(out.status, 0, out.stderr);
    assert.equal(out.waited, 20);
    assert.equal(reports(out)[0].name, gate.name);
    const skipped = assess(
      [{ ...release, current: [{ ...green, state: 'skipped' }] }],
      60,
      { kind: 'release' }
    );
    assert.equal(skipped.status, 1);
    assert.equal(skipped.stdout, '');
  });

  it('does not infer silence across unreadable steps or a missing execution start', () => {
    const incomplete = { ...running, completed: null };
    const observed = { ...running, completed: [] };
    const out = assess(
      [{ current: [incomplete] }, { current: [observed] }],
      25
    );
    assert.deepEqual(
      reports(out).map((r) => r.progress),
      ['unknown', 'running']
    );
    const untimed = {
      ...observed,
      started: null,
      queued: 800,
      phase: 'running'
    };
    const result = assess([{ current: [untimed] }, { current: [untimed] }], 25);
    assert.equal(reports(result).at(-1)?.elapsed, null);
    assert.equal(reports(result).at(-1)?.progress, 'unknown');
  });

  it('stops at the deadline with the pending job named', () => {
    const out = assess([pending, pending], 25);
    assert.equal(out.status, 1);
    assert.match(out.stderr, /promotion timed out: pending\s+CI \/ Gate/);
    assert.equal(out.waited, 25);
  });

  it('starts no snapshot when revalidation consumes the deadline', () => {
    const out = assess([{}], 1, {
      recheck: '1',
      events: 'yes',
      support: 'full'
    });
    assert.equal(out.status, 1);
    assert.match(out.stderr, /timed out/);
    assert.deepEqual(out.calls, [
      '1000 watch checks github.com/example/project 7',
      '1001 remove mine'
    ]);
  });

  it('refuses a green read that finishes after the deadline', () => {
    const out = assess([{}], 25, { reading: '30' });
    assert.equal(out.status, 1);
    assert.equal(out.stdout, '');
    assert.match(out.stderr, /promotion timed out/);
  });

  it('discards the assessment if the head moves while waiting', () => {
    const out = assess([
      pending,
      { after: { ...identity, sha: 'c'.repeat(40) } }
    ]);
    assert.equal(out.status, 1);
    assert.match(out.stderr, /promotion identity changed/);
    assert.equal(out.stdout, '');
    assert.equal(out.waited, 20);
  });
});

it('sync previews and reports the verified repository with a web port and an SSH push port', () => {
  world(
    (git, dir) => released(git, dir, 'dev'),
    (clone, remote) => {
      const qualified = 'ghe.example:8443/Octo/App';
      const web = `https://${qualified}`;
      const ssh = 'ssh://git@ghe.example:2222/Octo/App.git';
      const git = (...args: string[]) =>
        execFileSync('git', args, { cwd: clone });
      git('remote', 'set-url', 'origin', `${web}.git`);
      git('remote', 'set-url', '--push', 'origin', ssh);
      writeFileSync(
        join(clone, 'gh'),
        `#!/bin/sh
case "$1" in
  auth) [ "$4" = ghe.example:8443 ] ;;
  api) [ "$2" = repos/Octo/App ] && [ "$4" = ghe.example:8443 ] &&
       printf '%s\\n' '{"id":7,"full_name":"Octo/App","html_url":"${web}","clone_url":"${web}.git","ssh_url":"${ssh}","fork":false}' ;;
  *) exit 1 ;;
esac
`,
        { mode: 0o755 }
      );
      const binding = text.match(
        /^```sh\n(release_forge\(\)[\s\S]*?)^```/m
      )?.[1];
      assert.ok(binding);
      const run = (change: string) =>
        spawnSync(
          'sh',
          [
            '-c',
            `set -e
${binding}
repo=$(printf '%s' "$destination" | jq -er .webUrl)
qualified=$(printf '%s' "$destination" | jq -er .qualified)
git() {
  if [ "$1" = fetch ]; then
    command git fetch --quiet "$transport" "+refs/heads/*:refs/remotes/$remote/*"
  elif [ "$1" = push ]; then
    printf ' \\t%s\\tfast-forward\\n' ":refs/heads/$stage"
  else
    command git "$@"
  fi
}
base=main stages=dev
{
${syncPlan}
} > "$plan_file"
cat "$plan_file"
read -r action stage from to count <<EOF
$(sed -n '2p' "$plan_file")
EOF
${change}
set +e
${syncPush}`
          ],
          {
            cwd: clone,
            encoding: 'utf8',
            env: {
              ...process.env,
              PATH: `${clone}:${process.env.PATH}`,
              skill: join(ROOT, 'skills/repo/release'),
              forge_target: qualified,
              transport: remote,
              plan_file: join(clone, 'plan')
            }
          }
        );
      const result = run('');
      assert.equal(result.status, 0, result.stderr);
      assert.equal(
        result.stdout.split('\n')[0],
        `destination origin ${qualified}`
      );
      assert.match(result.stdout, /^sync dev /m);
      assert.match(
        result.stdout,
        /^dev on ghe\.example:8443\/Octo\/App: synced /m
      );
      const drift = run(
        'git remote set-url --push origin ssh://git@ghe.example:2223/Octo/App.git'
      );
      assert.notEqual(drift.status, 0, drift.stdout);
      assert.doesNotMatch(drift.stdout, /synced/);
      for (const other of [
        'ssh://git@ghe.example:2223/Octo/App.git',
        'ssh://git@ghe.example:2222/Octo/app.git'
      ]) {
        git('remote', 'set-url', '--push', 'origin', other);
        const refused = run('');
        assert.notEqual(refused.status, 0, refused.stdout);
        assert.equal(refused.stdout, '');
      }
      git('remote', 'set-url', '--push', 'origin', ssh);
      git('remote', 'set-url', '--push', '--add', 'origin', ssh);
      const multiple = run('');
      assert.notEqual(multiple.status, 0, multiple.stdout);
      assert.equal(multiple.stdout, '');
    }
  );
});

// The stage mechanics use local bare repositories. The verified web/SSH case
// above drives the resolver with actual Git URLs.
const shown = (repo: string) => {
  const scp = /^[^@/:]+@([^:]+):(.+)$/.exec(repo);
  if (scp) return `${scp[1]}/${scp[2]}`.replace(/\.git$/, '');
  if (!repo.includes('://'))
    return repo.replace(/\/$/, '').replace(/\.git$/, '');
  const url = new URL(repo.replace(/^([a-z]+:\/\/)[^/@]*@/, '$1'));
  const host = url.protocol === 'file:' ? 'localhost' : url.host;
  return `${host}${url.pathname}`.replace(/\.git$/, '');
};

const syncFixture = (cwd: string, repo: string, remote = 'origin') => {
  const urls = (...flags: string[]) =>
    execFileSync('git', ['remote', 'get-url', ...flags, remote], {
      cwd,
      encoding: 'utf8'
    })
      .trimEnd()
      .split('\n');
  const qualified = shown(repo);
  const proof = JSON.stringify({
    provider: 'github',
    id: 7,
    qualified,
    remote
  });
  const [from] = urls();
  const targets = urls('--push', '--all');
  const [target] = targets;
  assert.ok(from && target);
  const failure =
    targets.length > 1
      ? 'more than one push URL'
      : shown(target) !== qualified
        ? `${remote} pushes to another repository`
        : '';
  return `
remote='${remote}'
qualified='${qualified}'
destination='${proof}'
push_proof="$destination"
release_recheck() {
  ${shown(from) === qualified ? ':' : "echo 'no remote matches the release fetch' >&2; return 1"}
}
release_push() {
  ${failure ? `echo '${failure}' >&2; return 1` : 'printf "%s\\n" "$destination"'}
}
`;
};

/**
 * The sync plan against the release repository `repo` for `stages` (nearest the release
 * branch first), one verdict per line.
 */
const plan = (cwd: string, repo: string, ...stages: string[]) =>
  spawnSync(
    'bash',
    [
      '-c',
      `${syncFixture(cwd, repo)}\nbase=main\nstages='${stages.join('\n')}'\n${syncPlan}`
    ],
    { cwd, encoding: 'utf8' }
  );

/** The push of one confirmed `sync` line, with the destination its plan named. */
const push = (
  cwd: string,
  repo: string,
  stage: string,
  from: string,
  to: string
) =>
  spawnSync(
    'bash',
    [
      '-c',
      `${syncFixture(cwd, repo)}\nstage=${stage}\nfrom=${from}\nto=${to}\n${syncPush}`
    ],
    { cwd, encoding: 'utf8' }
  );

/** Another clone of `remote` that moves `stage` behind the plan's back. */
const racer = (
  remote: string,
  stage: string,
  move: (git: (...args: string[]) => string) => void
) => {
  const dir = mkdtempSync(join(tmpdir(), 'release-racer-'));
  try {
    execFileSync('git', ['clone', '-q', '-b', stage, remote, dir]);
    move((...args: string[]) =>
      execFileSync(
        'git',
        [
          '-c',
          'user.name=t',
          '-c',
          'user.email=t@example.invalid',
          '-c',
          'tag.gpgsign=false',
          ...args
        ],
        { cwd: dir, encoding: 'utf8' }
      )
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

it('sync uses the selected upstream when origin fetches the same project and pushes to a fork', () => {
  world(
    (git, dir) => released(git, dir, 'dev'),
    (clone, repo) => {
      execFileSync('git', ['remote', 'add', 'upstream', repo], { cwd: clone });
      execFileSync(
        'git',
        ['remote', 'set-url', '--push', 'origin', `${repo}-fork`],
        { cwd: clone }
      );
      const result = spawnSync(
        'sh',
        ['-c', `${syncFixture(clone, repo, 'upstream')}\n${syncPlan}`],
        {
          cwd: clone,
          encoding: 'utf8',
          env: {
            ...process.env,
            base: 'main',
            stages: 'dev'
          }
        }
      );
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /^destination upstream /);
    }
  );
});

const has = (remote: string, branch: string) =>
  spawnSync(
    'git',
    ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`],
    {
      cwd: remote
    }
  ).status === 0;

const tip = (remote: string, branch: string) =>
  execFileSync('git', ['rev-parse', branch], {
    cwd: remote,
    encoding: 'utf8'
  }).trim();

/** What git itself prints; the recipes print their own messages instead. */
const fromGit =
  /^(error|fatal|hint|remote|warning):|^To |failed to push|\[(rejected|remote rejected|up to date)\]/m;

/** Work on dev promoted up the chain with merge commits, then the release committed on main. */
const released = (
  git: (...args: string[]) => string,
  dir: string,
  ...earlier: string[]
) => {
  commit(git, dir, 'chore(main): release 1.0.0', '{ ".": "1.0.0" }');
  for (const stage of earlier) git('branch', stage);
  git('checkout', '-q', 'dev');
  commit(git, dir, 'feat: the work');
  let below = 'dev';
  for (const stage of [...earlier.slice(1), 'main']) {
    git('checkout', '-q', stage);
    git(
      'merge',
      '-q',
      '--no-ff',
      '-m',
      `chore: merge ${below} into ${stage}`,
      below
    );
    below = stage;
  }
  commit(git, dir, 'chore(main): release 1.1.0', '{ ".": "1.1.0" }');
};

describe('after the release the earlier stages are fast-forwarded to the release branch', () => {
  it('an integration branch the release left behind is planned as a fast-forward', () => {
    world(
      (git, dir) => {
        commit(git, dir, 'chore(main): release 1.0.0', '{ ".": "1.0.0" }');
        git('checkout', '-q', '-b', 'dev');
        commit(git, dir, 'feat: the work');
        git('checkout', '-q', 'main');
        git(
          'merge',
          '-q',
          '--no-ff',
          '-m',
          'chore: merge dev into main',
          'dev'
        );
        commit(git, dir, 'chore(main): release 1.1.0', '{ ".": "1.1.0" }');
      },
      (clone, remote) => {
        const out = plan(clone, remote, 'dev');
        assert.equal(out.status, 0, out.stderr);
        const from = tip(remote, 'dev');
        const to = tip(remote, 'main');
        assert.deepEqual(out.stdout.trim().split('\n'), [
          `destination origin ${shown(remote)}`,
          `sync dev ${from} ${to} 2`
        ]);

        const pushed = push(clone, remote, 'dev', from, to);
        assert.equal(pushed.status, 0, pushed.stderr);
        assert.equal(tip(remote, 'dev'), to);
        assert.equal(tip(remote, 'main'), to);
      }
    );
  });

  it('a branch already at the release is current, and nothing is planned', () => {
    world(
      (git, dir) => {
        commit(git, dir, 'chore(main): release 1.1.0', '{ ".": "1.1.0" }');
        git('branch', 'dev');
      },
      (clone, remote) => {
        const out = plan(clone, remote, 'dev');
        assert.equal(out.status, 0, out.stderr);
        assert.deepEqual(out.stdout.trim().split('\n'), [
          `destination origin ${shown(remote)}`,
          'current dev'
        ]);
      }
    );
  });

  it('work that landed while the release was open skips the sync and moves nothing', () => {
    world(
      (git, dir) => {
        commit(git, dir, 'chore(main): release 1.0.0', '{ ".": "1.0.0" }');
        git('branch', 'dev');
        commit(git, dir, 'chore(main): release 1.1.0', '{ ".": "1.1.0" }');
        git('checkout', '-q', 'dev');
        commit(git, dir, 'feat: landed meanwhile');
        git('checkout', '-q', 'main');
      },
      (clone, remote) => {
        const dev = tip(remote, 'dev');
        const main = tip(remote, 'main');
        const out = plan(clone, remote, 'dev');
        assert.equal(out.status, 0, out.stderr);
        assert.deepEqual(out.stdout.trim().split('\n'), [
          `destination origin ${shown(remote)}`,
          'skip dev diverged 1'
        ]);
        assert.equal(tip(remote, 'dev'), dev);
        assert.equal(tip(remote, 'main'), main);
      }
    );
  });

  it('a chain syncs edge by edge, nearest the release branch first', () => {
    world(
      (git, dir) => released(git, dir, 'dev', 'staging'),
      (clone, remote) => {
        const out = plan(clone, remote, 'staging', 'dev');
        assert.equal(out.status, 0, out.stderr);
        const to = tip(remote, 'main');
        assert.deepEqual(out.stdout.trim().split('\n'), [
          `destination origin ${shown(remote)}`,
          `sync staging ${tip(remote, 'staging')} ${to} 2`,
          `sync dev ${tip(remote, 'dev')} ${to} 3`
        ]);
      }
    );
  });

  it('a stage that cannot fast-forward leaves every stage below it where it is', () => {
    world(
      (git, dir) => {
        released(git, dir, 'dev', 'staging');
        git('checkout', '-q', 'staging');
        commit(git, dir, 'fix: only on staging');
        git('checkout', '-q', 'main');
      },
      (clone, remote) => {
        const out = plan(clone, remote, 'staging', 'dev');
        assert.equal(out.status, 0, out.stderr);
        assert.deepEqual(out.stdout.trim().split('\n'), [
          `destination origin ${shown(remote)}`,
          'skip staging diverged 1',
          'skip dev not reached'
        ]);
      }
    );
  });

  it('a branch that moved after the plan refuses the push instead of being overwritten', () => {
    world(
      (git, dir) => released(git, dir, 'dev'),
      (clone, remote) => {
        const from = tip(remote, 'dev');
        const to = tip(remote, 'main');
        racer(remote, 'dev', (git) => {
          git('commit', '-q', '--allow-empty', '-m', 'feat: raced');
          git('push', '-q', 'origin', 'dev');
        });
        const raced = tip(remote, 'dev');

        const pushed = push(clone, remote, 'dev', from, to);
        assert.notEqual(pushed.status, 0, pushed.stdout);
        assert.equal(tip(remote, 'dev'), raced);
        assert.match(
          pushed.stderr,
          /^dev on .*: moved or deleted since the plan/m
        );
        assert.doesNotMatch(pushed.stdout + pushed.stderr, fromGit);
      }
    );
  });

  it('a branch deleted after the plan is not recreated by the push', () => {
    world(
      (git, dir) => released(git, dir, 'dev'),
      (clone, remote) => {
        const from = tip(remote, 'dev');
        const to = tip(remote, 'main');
        racer(remote, 'dev', (git) => {
          git('push', '-q', 'origin', ':refs/heads/dev');
        });

        const pushed = push(clone, remote, 'dev', from, to);
        assert.notEqual(pushed.status, 0, pushed.stdout);
        assert.equal(has(remote, 'dev'), false);
        assert.match(
          pushed.stderr,
          /^dev on .*: moved or deleted since the plan/m
        );
        assert.doesNotMatch(pushed.stdout + pushed.stderr, fromGit);
      }
    );
  });

  it('a branch that moved along the same history after the plan refuses the push', () => {
    world(
      (git, dir) => released(git, dir, 'dev'),
      (clone, remote) => {
        const from = tip(remote, 'dev');
        const to = tip(remote, 'main');
        const between = execFileSync('git', ['rev-parse', `${to}~1`], {
          cwd: remote,
          encoding: 'utf8'
        }).trim();
        assert.notEqual(between, from);
        racer(remote, 'dev', (git) => {
          git('push', '-q', 'origin', `${between}:refs/heads/dev`);
        });

        const pushed = push(clone, remote, 'dev', from, to);
        assert.notEqual(pushed.status, 0, pushed.stdout);
        assert.equal(tip(remote, 'dev'), between);
        assert.match(
          pushed.stderr,
          /^dev on .*: moved or deleted since the plan/m
        );
        assert.doesNotMatch(pushed.stdout + pushed.stderr, fromGit);
      }
    );
  });

  it('a stage another push already brought to the release stops the walk before the next edge', () => {
    world(
      (git, dir) => released(git, dir, 'dev', 'staging'),
      (clone, remote) => {
        const out = plan(clone, remote, 'staging', 'dev');
        assert.equal(out.status, 0, out.stderr);
        const syncs = out.stdout
          .trim()
          .split('\n')
          .filter((line) => line.startsWith('sync '));
        assert.equal(syncs.length, 2);
        const dev = tip(remote, 'dev');
        const to = tip(remote, 'main');
        racer(remote, 'staging', (git) => {
          git('push', '-q', 'origin', `${to}:refs/heads/staging`);
        });

        const refused: string[] = [];
        for (const line of syncs) {
          const [, stage = '', from = '', target = ''] = line.split(' ');
          const pushed = push(clone, remote, stage, from, target);
          if (pushed.status !== 0) {
            refused.push(stage);
            assert.match(
              pushed.stderr,
              /^staging on .*: moved since the plan/m
            );
            assert.doesNotMatch(pushed.stdout + pushed.stderr, fromGit);
            break;
          }
        }
        assert.deepEqual(refused, ['staging']);
        assert.equal(tip(remote, 'staging'), to);
        assert.equal(tip(remote, 'dev'), dev);
      }
    );
  });

  it('the push publishes the stage and no local tag, even with push.followTags set', () => {
    world(
      (git, dir) => released(git, dir, 'dev'),
      (clone, remote) => {
        const out = plan(clone, remote, 'dev');
        assert.equal(out.status, 0, out.stderr);
        const from = tip(remote, 'dev');
        const to = tip(remote, 'main');
        execFileSync('git', ['config', 'push.followTags', 'true'], {
          cwd: clone
        });
        execFileSync(
          'git',
          [
            '-c',
            'user.name=t',
            '-c',
            'user.email=t@example.invalid',
            '-c',
            'tag.gpgsign=false',
            'tag',
            '-a',
            '-m',
            'local only',
            'local-only',
            to
          ],
          { cwd: clone }
        );

        const pushed = push(clone, remote, 'dev', from, to);
        assert.equal(pushed.status, 0, pushed.stderr);
        assert.equal(tip(remote, 'dev'), to);
        assert.equal(
          spawnSync(
            'git',
            ['rev-parse', '--verify', '--quiet', 'refs/tags/local-only'],
            { cwd: remote }
          ).status,
          1
        );
      }
    );
  });

  it('a credential in a remote URL is never printed, on success or on a stop', () => {
    world(
      (git, dir) => released(git, dir, 'dev'),
      (clone, remote) => {
        const secret = 's3cret-token';
        const url = `file://x-access-token:${secret}@localhost${remote}`;
        execFileSync('git', ['remote', 'set-url', 'origin', url], {
          cwd: clone
        });
        const out = plan(clone, `file://localhost${remote}`, 'dev');
        assert.equal(out.status, 0, out.stderr);
        assert.equal(
          out.stdout.split('\n')[0],
          `destination origin localhost${shown(remote)}`
        );
        const from = tip(remote, 'dev');
        const to = tip(remote, 'main');
        const pushed = push(
          clone,
          `file://localhost${remote}`,
          'dev',
          from,
          to
        );
        assert.equal(pushed.status, 0, pushed.stderr);
        assert.equal(tip(remote, 'dev'), to);

        execFileSync(
          'git',
          [
            'remote',
            'set-url',
            '--push',
            'origin',
            `https://x-access-token:${secret}@github.com/someone/Repo.git`
          ],
          { cwd: clone }
        );
        const stopped = plan(clone, `file://localhost${remote}`, 'dev');
        assert.notEqual(stopped.status, 0, stopped.stdout);
        assert.match(stopped.stderr, /^origin pushes to another repository/m);
        const refused = push(
          clone,
          `file://localhost${remote}`,
          'dev',
          from,
          to
        );
        assert.notEqual(refused.status, 0, refused.stdout);
        const missing = plan(
          clone,
          `https://x-access-token:${secret}@github.com/owner/elsewhere`,
          'dev'
        );
        assert.notEqual(missing.status, 0, missing.stdout);
        execFileSync(
          'git',
          ['remote', 'set-url', '--push', '--delete', 'origin', '.'],
          {
            cwd: clone
          }
        );
        racer(remote, 'dev', (git) => {
          git('commit', '-q', '--allow-empty', '-m', 'feat: raced');
          git('push', '-q', 'origin', 'dev');
        });
        const rejected = push(
          clone,
          `file://localhost${remote}`,
          'dev',
          to,
          to
        );
        assert.notEqual(rejected.status, 0, rejected.stdout);
        assert.match(
          rejected.stderr,
          new RegExp(
            `^dev on localhost${shown(remote)}: moved or deleted since the plan`,
            'm'
          )
        );

        execFileSync(
          'git',
          [
            'remote',
            'set-url',
            'origin',
            `file://x-access-token:${secret}@localhost${remote}-gone.git`
          ],
          { cwd: clone }
        );
        const unfetched = plan(clone, `file://localhost${remote}-gone`, 'dev');
        assert.notEqual(unfetched.status, 0, unfetched.stdout);
        assert.equal(unfetched.stdout, '');
        assert.match(
          unfetched.stderr,
          new RegExp(`could not fetch from localhost${remote}-gone`)
        );

        for (const run of [
          out,
          pushed,
          stopped,
          refused,
          missing,
          rejected,
          unfetched
        ]) {
          assert.doesNotMatch(run.stdout + run.stderr, new RegExp(secret));
          assert.doesNotMatch(run.stdout + run.stderr, fromGit);
        }
      }
    );
  });

  it('a push URL that is not the release repository stops the plan and the push', () => {
    world(
      (git, dir) => released(git, dir, 'dev'),
      (clone, remote) => {
        const fork = `${remote}-fork.git`;
        execFileSync('git', ['clone', '-q', '--bare', remote, fork]);
        try {
          execFileSync('git', ['remote', 'set-url', '--push', 'origin', fork], {
            cwd: clone
          });
          const from = tip(fork, 'dev');
          const to = tip(remote, 'main');

          const out = plan(clone, remote, 'dev');
          assert.notEqual(out.status, 0, out.stdout);
          assert.doesNotMatch(out.stdout, /^sync /m);
          assert.match(out.stderr, /pushes to/);

          const pushed = push(clone, remote, 'dev', from, to);
          assert.notEqual(pushed.status, 0, pushed.stdout);
          assert.equal(tip(fork, 'dev'), from);
          assert.equal(tip(remote, 'dev'), from);
        } finally {
          rmSync(fork, { recursive: true, force: true });
        }
      }
    );
  });

  it('a remote with more than one push URL stops the plan and the push', () => {
    world(
      (git, dir) => released(git, dir, 'dev', 'staging'),
      (clone, remote) => {
        for (const url of [remote, `${remote}/`])
          execFileSync(
            'git',
            ['remote', 'set-url', '--add', '--push', 'origin', url],
            {
              cwd: clone
            }
          );
        const from = tip(remote, 'staging');
        const to = tip(remote, 'main');

        const out = plan(clone, remote, 'staging', 'dev');
        assert.notEqual(out.status, 0, out.stdout);
        assert.equal(out.stdout, '');
        assert.match(out.stderr, /more than one push URL/);

        const pushed = push(clone, remote, 'staging', from, to);
        assert.notEqual(pushed.status, 0, pushed.stdout);
        assert.match(pushed.stderr, /more than one push URL/);
        assert.equal(tip(remote, 'staging'), from);
      }
    );
  });

  it("a push the remote rejects is reported by stage and reason, without git's output", () => {
    world(
      (git, dir) => released(git, dir, 'dev'),
      (clone, remote) => {
        writeFileSync(
          join(remote, 'hooks', 'pre-receive'),
          '#!/bin/sh\necho "protected branch: see https://example.invalid/rules" >&2\nexit 1\n',
          { mode: 0o755 }
        );
        const from = tip(remote, 'dev');
        const to = tip(remote, 'main');

        const pushed = push(clone, remote, 'dev', from, to);
        assert.notEqual(pushed.status, 0, pushed.stdout);
        assert.equal(tip(remote, 'dev'), from);
        assert.match(
          pushed.stderr,
          /^dev on .*: the remote rejected the update/m
        );
        assert.doesNotMatch(pushed.stdout + pushed.stderr, fromGit);
        assert.doesNotMatch(pushed.stderr, /example\.invalid/);
      }
    );
  });

  it('a push rewrite to another repository stops the plan', () => {
    world(
      (git, dir) => released(git, dir, 'dev'),
      (clone, remote) => {
        execFileSync(
          'git',
          ['config', `url.${remote}-fork.git.pushInsteadOf`, remote],
          { cwd: clone }
        );
        const out = plan(clone, remote, 'dev');
        assert.notEqual(out.status, 0, out.stdout);
        assert.match(out.stderr, /pushes to/);
      }
    );
  });

  it('an ssh remote names the same repository as its https url', () => {
    world(
      (git, dir) => released(git, dir, 'dev'),
      (clone) => {
        execFileSync(
          'git',
          ['remote', 'set-url', 'origin', 'git@github.com:Owner/Repo.git'],
          { cwd: clone }
        );
        execFileSync(
          'git',
          [
            'remote',
            'set-url',
            '--push',
            'origin',
            'git@github.com:someone/Repo.git'
          ],
          { cwd: clone }
        );
        const out = plan(clone, 'https://github.com/Owner/Repo', 'dev');
        assert.notEqual(out.status, 0, out.stdout);
        assert.match(out.stderr, /origin pushes to/);
      }
    );
  });

  it('a checkout with no remote for the release repository stops the plan', () => {
    world(
      (git, dir) => released(git, dir, 'dev'),
      (clone) => {
        const out = plan(clone, 'https://github.com/owner/elsewhere', 'dev');
        assert.notEqual(out.status, 0, out.stdout);
        assert.equal(out.stdout, '');
        assert.match(out.stderr, /no remote/);
      }
    );
  });

  it('a shallow checkout stops the plan', () => {
    world(
      (git, dir) => released(git, dir, 'dev'),
      (_clone, remote) => {
        const shallow = mkdtempSync(join(tmpdir(), 'release-shallow-'));
        try {
          execFileSync('git', [
            'clone',
            '-q',
            '--depth=1',
            '--no-single-branch',
            `file://${remote}`,
            shallow
          ]);
          const out = plan(shallow, `file://${remote}`, 'dev');
          assert.equal(out.status, 1, out.stdout);
          assert.match(out.stderr, /shallow/);
          assert.equal(out.stdout, '');
        } finally {
          rmSync(shallow, { recursive: true, force: true });
        }
      }
    );
  });
});

describe('an issue is shipped when the head its review accepted is on the default branch', () => {
  /**
   * The verdict on the head `build` returns. The clone tracks `main` alone, and what `later`
   * does to the remote happens after the clone. `pulls` is the forge's answer for that head.
   */
  const verdict = (
    build: (
      git: (...args: string[]) => string,
      dir: string
    ) => { head: string; pulls?: object[] },
    {
      later = (_remote: string) => {},
      broken = false,
      fork = undefined as 'stale' | 'ahead' | 'alone' | undefined
    } = {}
  ) => {
    let given: { head: string; pulls?: object[] } = { head: '' };
    return world(
      (git, dir) => {
        commit(git, dir, 'chore: initial');
        git('checkout', '-q', '-b', 'dev');
        given = build(git, dir);
        git('checkout', '-q', 'main');
      },
      (clone, remote) => {
        const git = (...args: string[]) =>
          execFileSync('git', args, { cwd: clone, encoding: 'utf8' });
        git(
          'config',
          'remote.origin.fetch',
          '+refs/heads/main:refs/remotes/origin/main'
        );
        later(remote);
        if (broken) git('remote', 'set-url', 'origin', `${remote}.gone`);
        if (fork) {
          // `origin` is the maintainer's fork, `upstream` the release repository.
          const copy = `${clone}-fork.git`;
          execFileSync('git', ['clone', '-q', '--bare', remote, copy]);
          execFileSync(
            'git',
            [
              'update-ref',
              'refs/heads/main',
              fork === 'stale' ? 'refs/heads/main~1' : 'refs/heads/dev'
            ],
            { cwd: copy }
          );
          git('remote', 'set-url', 'origin', copy);
          if (fork !== 'alone') git('remote', 'add', 'upstream', remote);
        }
        const answer = given.pulls ? JSON.stringify(given.pulls) : '';
        return spawnSync(
          'sh',
          [
            '-c',
            `release_recheck() { [ "$remote" != missing ]; }
gh() {
  for filter; do :; done
  [ -n "$answer" ] || { echo '{"message":"main"}'; return 1; }
  printf '%s' "$answer" | jq -r "$filter"
}
${cut('# shipped:begin', '# shipped:end')}`
          ],
          {
            cwd: clone,
            encoding: 'utf8',
            env: {
              ...process.env,
              head: given.head,
              default: 'main',
              remote:
                fork === 'alone' ? 'missing' : fork ? 'upstream' : 'origin',
              answer
            }
          }
        ).stdout.trim();
      }
    );
  };
  const tip = (git: (...args: string[]) => string, ref = 'HEAD') =>
    git('rev-parse', ref).trim();
  const promote = (git: (...args: string[]) => string) => {
    git('checkout', '-q', 'main');
    git('merge', '-q', '--no-ff', '-m', 'chore: merge dev into main', 'dev');
  };

  it('the accepted head itself, promoted with a merge commit', () => {
    assert.equal(
      verdict((git, dir) => {
        commit(git, dir, 'fix: complete it');
        const head = tip(git);
        promote(git);
        return { head };
      }),
      'shipped'
    );
  });

  it('a promotion that landed after the last fetch counts', () => {
    assert.equal(
      verdict(
        (git, dir) => {
          commit(git, dir, 'fix: complete it');
          return { head: tip(git) };
        },
        {
          later: (remote) =>
            execFileSync(
              'git',
              ['update-ref', 'refs/heads/main', 'refs/heads/dev'],
              { cwd: remote }
            )
        }
      ),
      'shipped'
    );
  });

  it('a squashed pull request ships with its merge commit, not before', () => {
    for (const promoted of [true, false])
      assert.equal(
        verdict((git, dir) => {
          git('checkout', '-q', '-b', 'fix');
          commit(git, dir, 'fix: complete it');
          const head = tip(git);
          git('checkout', '-q', 'dev');
          git('merge', '-q', '--squash', 'fix');
          git('commit', '-q', '-m', 'fix: complete it (#1)');
          const merge = tip(git);
          if (promoted) promote(git);
          return {
            head,
            pulls: [
              {
                merged_at: '2026-01-01',
                merge_commit_sha: merge,
                head: { sha: head }
              }
            ]
          };
        }),
        promoted ? 'shipped' : ''
      );
  });

  it('an earlier commit of the same issue ships nothing', () => {
    assert.equal(
      verdict((git, dir) => {
        commit(git, dir, 'fix: first part\n\nRefs ENG-12');
        promote(git);
        const test = tip(git, 'main');
        git('checkout', '-q', 'dev');
        commit(git, dir, 'fix: the accepted part\n\nRefs ENG-12');
        // An open request's merge commit is only the forge's test merge.
        return {
          head: tip(git),
          pulls: [
            {
              merged_at: null,
              merge_commit_sha: test,
              head: { sha: tip(git) }
            }
          ]
        };
      }),
      ''
    );
  });

  it('a pull request that merged another head than the accepted one ships nothing', () => {
    assert.equal(
      verdict((git, dir) => {
        git('checkout', '-q', '-b', 'fix');
        commit(git, dir, 'fix: complete it');
        const head = tip(git);
        git('revert', '--no-edit', 'HEAD');
        commit(git, dir, 'docs: describe it');
        const last = tip(git);
        git('checkout', '-q', 'dev');
        git('merge', '-q', '--squash', 'fix');
        git('commit', '-q', '-m', 'docs: describe it (#1)');
        const merge = tip(git);
        promote(git);
        return {
          head,
          pulls: [
            {
              merged_at: '2026-01-01',
              merge_commit_sha: merge,
              head: { sha: last }
            }
          ]
        };
      }),
      ''
    );
  });

  it("a fork's default branch says nothing, whatever it is called", () => {
    const build =
      (promoted: boolean) =>
      (git: (...args: string[]) => string, dir: string) => {
        commit(git, dir, 'fix: complete it');
        const head = tip(git);
        if (promoted) promote(git);
        return { head, pulls: [] };
      };
    assert.equal(verdict(build(true), { fork: 'stale' }), 'shipped');
    assert.equal(verdict(build(false), { fork: 'ahead' }), '');
    // No remote fetches from the release repository: unverified.
    assert.equal(verdict(build(false), { fork: 'alone' }), '');
  });

  it('a verdict without a full SHA, and a failed fetch, prove nothing', () => {
    for (const head of ['', 'main', 'HEAD'])
      assert.equal(
        verdict(() => ({ head })),
        '',
        head
      );
    assert.equal(
      verdict((git) => ({ head: tip(git, 'main').slice(0, 12) })),
      ''
    );
    assert.equal(
      verdict((git) => ({ head: tip(git, 'main') }), { broken: true }),
      ''
    );
  });

  it('the opening it looks for is the one the review writes', () => {
    const review = readFileSync(
      join(ROOT, 'skills/work/review-issue/REFERENCE.md'),
      'utf8'
    );
    assert.ok(review.includes('\nAI review — accepted (head <sha>): …'));
    assert.ok(review.includes('### Reading the blocking verdicts'));
    assert.ok(text.includes('`AI review — accepted (head <sha>)`'));
  });
});

describe('nothing after a merge runs before the forge reports it merged', () => {
  const target = {
    host: 'github.com',
    repository: 'example/project',
    qualified: 'github.com/example/project',
    repo_id: '1',
    n: '7'
  };
  const request = `[ "$#" = 4 ] && [ "$*" = "api --hostname github.com repos/example/project/pulls/7" ] || {
  echo "unexpected gh arguments: $*" >&2
  exit 1
}`;
  const assessed = (headRef: string) =>
    JSON.stringify({
      repo: target.qualified,
      number: 7,
      headRef,
      baseRef: 'main',
      sha: 'a'.repeat(40),
      baseSha: 'b'.repeat(40)
    });
  const pull = (ref: string) => ({
    number: 7,
    head: { repo: { id: 1 }, ref, sha: 'a'.repeat(40) },
    base: { repo: { id: 1 }, ref: 'main', sha: 'b'.repeat(40) },
    state: 'open',
    merged: false,
    // GitHub can report a test merge while the PR is open.
    merge_commit_sha: 'd'.repeat(40)
  });
  const landedPull = (ref: string) => ({
    ...pull(ref),
    base: { ...pull(ref).base, sha: 'c'.repeat(40) },
    state: 'closed',
    merged: true,
    merge_commit_sha: 'c'.repeat(40)
  });
  /** The read-back against a `gh` that answers each call with the next of `answers`. */
  const readBack = (timeout: string, answers: string[], options = {}) => {
    const bin = mkdtempSync(join(tmpdir(), 'release-merged-'));
    try {
      answers.forEach((answer, i) =>
        writeFileSync(join(bin, `answer-${i}`), answer)
      );
      // Reuse the last state until another answer arrives.
      writeFileSync(
        join(bin, 'gh'),
        `#!/bin/sh
${request}
echo "$(date +%s) view" >> "$dir/events"
n=$(cat "${bin}/calls" 2>/dev/null || echo 0)
echo $((n + 1)) > "${bin}/calls"
[ -e "${bin}/answer-$n" ] || n=${answers.length - 1}
[ -s "${bin}/answer-$n" ] || exit 1
cat "${bin}/answer-$n"
`,
        { mode: 0o755 }
      );
      writeFileSync(join(bin, 'events'), '');
      writeFileSync(join(bin, 'clock'), '1000\n');
      writeFileSync(
        join(bin, 'sleep'),
        `#!/bin/sh\necho $(($(cat "${bin}/clock") + $1)) > "${bin}/clock"\n`,
        { mode: 0o755 }
      );
      writeFileSync(join(bin, 'date'), `#!/bin/sh\ncat "${bin}/clock"\n`, {
        mode: 0o755
      });
      const done = spawnSync(
        'sh',
        [
          '-c',
          `${hostEvents}
wait_recheck() { sleep "\${recheck:-0}"; }
effect=pending
${observer()}
${cut('# merged:begin', '# merged:end')}\necho "next $merged"`
        ],
        {
          encoding: 'utf8',
          env: {
            ...process.env,
            PATH: `${bin}:${process.env.PATH}`,
            ...target,
            dir: bin,
            assessed: assessed('dev'),
            timeout,
            ...options
          }
        }
      );
      const waited = Number(readFileSync(join(bin, 'clock'), 'utf8')) - 1000;
      const calls = readFileSync(join(bin, 'events'), 'utf8')
        .trim()
        .split('\n');
      return { ...done, waited, calls };
    } finally {
      rmSync(bin, { recursive: true, force: true });
    }
  };
  const queued = JSON.stringify(pull('dev'));
  const merged = JSON.stringify(landedPull('dev'));

  for (const kind of ['promotion', 'release']) {
    it(`${kind} stops on drift or incomplete merge evidence before a later green response`, () => {
      const open = pull(kind);
      const done = landedPull(kind);
      for (const invalid of [
        { ...done, number: 8 },
        { ...done, head: { ...done.head, repo: { id: 2 } } },
        { ...done, base: { ...done.base, repo: { id: 2 } } },
        { ...done, base: { ...done.base, ref: 'other' } },
        { ...done, head: { ...done.head, sha: 'e'.repeat(40) } },
        { ...open, base: { ...open.base, sha: 'e'.repeat(40) } },
        { ...done, merged: null },
        { ...done, merge_commit_sha: null },
        { ...done, merge_commit_sha: 'abc' },
        { ...open, merged: true }
      ]) {
        const first = JSON.stringify(invalid);
        const out = readBack('60', [first, JSON.stringify(done)], {
          assessed: assessed(kind)
        });
        assert.equal(out.status, 1, first);
        assert.equal(out.stdout, '', first);
        assert.deepEqual(out.calls, ['1000 view'], first);
        assert.doesNotMatch(out.stderr, /closed without a merge/);
      }
    });

    it(`${kind} stops immediately on unmerged closure despite a test merge SHA`, () => {
      const open = pull(kind);
      const out = readBack(
        '60',
        [JSON.stringify(open), JSON.stringify({ ...open, state: 'closed' })],
        { assessed: assessed(kind) }
      );
      assert.equal(out.status, 1);
      assert.equal(out.stdout, '');
      assert.match(out.stderr, /#7 was closed without a merge/);
      assert.equal(out.waited, 20);
    });

    it(`${kind} reconciles duplicate wakes after a lost merge response across restart`, () => {
      const dir = mkdtempSync(join(tmpdir(), 'release-resume-'));
      try {
        const run = (at: number, state: string, signal = '') =>
          spawnSync(
            'sh',
            [
              '-c',
              `
date() { cat "$dir/clock"; }
sleep() { echo $(($(date +%s) + $1)) > "$dir/clock"; }
echo "$at" > "$dir/clock"
${hostEvents}
remember() { echo "$end" > "$dir/end"; }
submit() { record "submit $kind"; return 1; }
wait_recheck() { :; }
gh() {
  ${request}
  record "view $*"
  echo "$state"
}
effect=confirmed
if [ -e "$dir/end" ]; then effect=pending; deadline=$(cat "$dir/end"); fi
${observer()}
${cut('# merged:begin', '# merged:end')}
record "next $merged"`
            ],
            {
              encoding: 'utf8',
              timeout: 2000,
              env: {
                ...process.env,
                at: String(at),
                kind,
                state,
                signal,
                dir,
                events: 'yes',
                support: 'full',
                timeout: '90',
                ...target,
                assessed: assessed(kind)
              }
            }
          );
        const pending = JSON.stringify(pull(kind));
        const complete = JSON.stringify(landedPull(kind));
        const calls = () =>
          readFileSync(join(dir, 'events'), 'utf8').trim().split('\n');
        assert.equal(run(1000, pending, 'stop').status, 1);
        assert.equal(run(1001, pending, 'stop').status, 1);
        assert.equal(run(1002, JSON.stringify(landedPull('other'))).status, 1);
        assert.deepEqual(
          calls().filter((row) => row.includes(' wait ')),
          ['1000 wait 1090', '1001 wait 1090']
        );
        assert.equal(readFileSync(join(dir, 'end'), 'utf8').trim(), '1090');
        assert.equal(calls().filter((row) => row.includes(' next ')).length, 0);
        const landed = run(1055, complete);
        assert.equal(landed.status, 0, landed.stderr);
        assert.equal(run(1090, complete).status, 1);
        assert.deepEqual(
          calls().filter((row) => / submit | next /.test(row)),
          ['1000 submit ' + kind, '1055 next ' + 'c'.repeat(40)]
        );
        assert.equal(
          calls().filter((row) => row.endsWith('remove mine')).length,
          4
        );
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  }

  it('starts no merge read when revalidation consumes the saved deadline', () => {
    const out = readBack('90', [merged], {
      deadline: '1001',
      recheck: '1',
      events: 'yes',
      support: 'full'
    });
    assert.equal(out.status, 1);
    assert.match(out.stderr, /unresolved/);
    assert.deepEqual(out.calls, [
      '1000 watch merge github.com/example/project 7',
      '1001 remove mine'
    ]);
  });

  it('resumes a healthy merge watch after a failed view and falls back on actual loss', () => {
    const watch = { events: 'yes', support: 'full', arrival: '1050' };
    const recovered = readBack('90', ['', queued, merged], watch);
    assert.equal(recovered.status, 0, recovered.stderr);
    assert.deepEqual(recovered.calls, [
      '1000 watch merge github.com/example/project 7',
      '1000 view',
      '1000 wait 1020',
      '1020 view',
      '1020 wait 1090',
      '1050 view',
      '1050 remove mine'
    ]);
    const lost = readBack('90', [queued, queued, merged], {
      ...watch,
      signal: 'lost'
    });
    assert.equal(lost.status, 0, lost.stderr);
    assert.deepEqual(lost.calls.slice(1), [
      '1000 view',
      '1000 wait 1090',
      '1000 view',
      '1020 view',
      '1020 remove mine'
    ]);
  });

  it('keeps a resumed merge pending when the saved end precedes delivery', () => {
    const out = readBack('60', [queued, merged], { deadline: '1010' });
    assert.equal(out.waited, 10);
    assert.deepEqual(out.calls, ['1000 view']);
    assert.equal(out.status, 1);
    assert.equal(out.stdout, '');
    assert.match(out.stderr, /#7 merge unconfirmed.*end 1010/);
  });

  it('a queued PR stops the run at the timeout', () => {
    for (const timeout of ['0', '5', '50']) {
      const done = readBack(timeout, [queued]);
      assert.equal(done.status, 1);
      assert.equal(done.stdout, '');
      assert.match(done.stderr, /#7 merge unconfirmed/);
      assert.equal(done.waited, Number(timeout));
    }
  });

  it('a queue that lands the PR lets the run go on', () => {
    const done = readBack('60', [queued, '', merged]);
    assert.equal(done.status, 0, done.stderr);
    assert.equal(done.stdout.trim(), 'next ' + 'c'.repeat(40));
  });
});

describe('the fetch before a promotion prunes tracking refs and nothing else', () => {
  it('keeps a local tag under fetch.pruneTags', () => {
    world(
      (git, dir) => commit(git, dir, 'chore: initial'),
      (clone) => {
        const git = (...args: string[]) =>
          execFileSync('git', args, { cwd: clone, encoding: 'utf8' }).trim();
        git('-c', 'tag.gpgsign=false', 'tag', 'local-release');
        git('config', 'fetch.pruneTags', 'true');
        const fetches = text
          .split('\n')
          .filter((line) =>
            line.startsWith('release_recheck && git fetch --prune')
          );
        assert.ok(fetches.length > 0, 'the fetch recipe is gone');
        for (const line of fetches)
          execFileSync(
            'sh',
            ['-c', `remote=origin\nrelease_recheck() { :; }\n${line}`],
            { cwd: clone, stdio: 'pipe' }
          );
        assert.equal(git('tag', '--list'), 'local-release');
      }
    );
  });
});

describe('the merge question shows the push runs on the release branch', () => {
  const tip = 'a'.repeat(40);
  const promoted = 'b'.repeat(40);
  interface Job {
    name: string;
    status: string;
    conclusion: string | null;
  }
  interface Run {
    id: number;
    workflow: number;
    conclusion: string | null;
    status?: string;
    event?: string;
    branch?: string;
    sha?: string;
    jobs?: Job[];
    /** Jobs of an attempt that a rerun replaced: GitHub lists them only when asked for all. */
    replaced?: Job[];
  }
  interface Row {
    sha: string;
    runs?: number;
    unknown?: boolean;
    run?: number;
    job?: string | null;
    state?: string;
    url?: string;
  }
  const done = (name: string, conclusion: string): Job => ({
    name,
    status: 'completed',
    conclusion
  });
  const live = (name: string, status = 'in_progress'): Job => ({
    name,
    status,
    conclusion: null
  });
  const site = 'https://github.com/example/project/actions/runs';

  /** GitHub's two reads: filtered as asked, two rows a page, each path in `refused` a 403. */
  const forge = (runs: Run[], refused = '^$') => `#!/usr/bin/env node
const runs = ${JSON.stringify(runs)};
const args = process.argv.slice(2);
const at = args.find((arg) => arg.startsWith('repos/example/project/'));
const [path, query] = at.slice('repos/example/project/'.length).split('?');
const asked = new URLSearchParams(query);
args.forEach((arg, i) => {
  if (!['-f', '-F'].includes(args[i - 1])) return;
  if (!args.join(' ').match(/(-X|--method) GET/)) throw new Error('a field without GET posts');
  asked.set(arg.slice(0, arg.indexOf('=')), arg.slice(arg.indexOf('=') + 1));
});
if (new RegExp(${JSON.stringify(refused)}).test(path)) {
  console.error('gh: Resource not accessible by integration (HTTP 403)');
  process.exit(1);
}
const pages = (key, rows) => {
  for (let from = 0; from === 0 || (args.includes('--paginate') && from < rows.length); from += 2)
    console.log(JSON.stringify({ total_count: rows.length, [key]: rows.slice(from, from + 2) }));
};
const url = (run) => '${site}/' + run.id;
const one = path.match(/^actions\\/runs\\/(\\d+)\\/jobs$/);
if (one) {
  const run = runs.find(({ id }) => id === Number(one[1]));
  const jobs = [...(run.jobs ?? []), ...(asked.get('filter') === 'all' ? run.replaced ?? [] : [])];
  pages('jobs', jobs.map((job, i) => ({ ...job, html_url: url(run) + '/job/' + (i + 1) })));
} else if (path === 'actions/runs') {
  pages('workflow_runs', runs.map((run) => ({
    id: run.id, name: 'Workflow ' + run.workflow, workflow_id: run.workflow,
    path: '.github/workflows/' + run.workflow + '.yml', event: run.event ?? 'push',
    head_branch: run.branch ?? 'main', head_sha: run.sha ?? '${tip}',
    status: run.status ?? 'completed', conclusion: run.conclusion, html_url: url(run)
  })).filter((run) => ['event', 'head_sha'].every((key) => !asked.has(key) || asked.get(key) === run[key]) &&
    (!asked.has('branch') || asked.get('branch') === run.head_branch)));
} else throw new Error('no route ' + path);
`;

  /** What a step of the recipe prints, one JSON object a line. */
  const read = (
    runs: Run[],
    {
      refused,
      shown = [],
      step = 'push_runs',
      after = ''
    }: {
      refused?: string;
      shown?: Row[];
      step?: string;
      after?: string;
    } = {}
  ) => {
    const bin = mkdtempSync(join(tmpdir(), 'release-push-runs-'));
    try {
      writeFileSync(join(bin, 'gh'), forge(runs, refused), { mode: 0o755 });
      const out = spawnSync(
        'sh',
        ['-c', `${cut('# push-runs:begin', '# push-runs:end')}\n${step}`],
        {
          encoding: 'utf8',
          env: {
            ...process.env,
            PATH: `${bin}:${process.env.PATH}`,
            host: 'github.com',
            repository: 'example/project',
            base: 'main',
            base_sha: tip,
            promoted: after,
            shown: shown.map((row) => JSON.stringify(row)).join('\n')
          }
        }
      );
      assert.equal(out.status, 0, out.stderr);
      const rows = out.stdout
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Row);
      return {
        rows,
        listed: rows
          .filter((row) => row.run)
          .map((row) => [row.run, row.job, row.state, row.url]),
        said: out.stderr
      };
    } finally {
      rmSync(bin, { recursive: true, force: true });
    }
  };

  const green: Run = {
    id: 1,
    workflow: 10,
    conclusion: 'success',
    jobs: [done('Check', 'success')]
  };
  const release: Run = {
    id: 2,
    workflow: 20,
    conclusion: 'failure',
    jobs: [
      done('release-please', 'success'),
      done('publish', 'skipped'),
      done('site', 'failure')
    ]
  };

  it('names each failed or unfinished job, past the first page, and no decoy', () => {
    const { rows, listed } = read([
      green,
      { id: 90, workflow: 90, conclusion: 'failure', branch: 'dev' },
      { id: 91, workflow: 91, conclusion: 'failure', event: 'schedule' },
      { id: 92, workflow: 92, conclusion: 'failure', sha: promoted },
      { id: 3, workflow: 30, conclusion: 'neutral' },
      { id: 4, workflow: 40, conclusion: 'skipped' },
      release,
      {
        id: 5,
        workflow: 50,
        status: 'in_progress',
        conclusion: null,
        jobs: [done('lint', 'success'), live('pack'), live('e2e', 'queued')]
      },
      {
        id: 6,
        workflow: 60,
        conclusion: 'cancelled',
        jobs: [done('scan', 'cancelled')]
      }
    ]);
    assert.deepEqual(rows[0], { sha: tip, runs: 6 });
    assert.deepEqual(listed, [
      [2, 'site', 'failure', `${site}/2/job/3`],
      [5, 'pack', 'in_progress', `${site}/5/job/2`],
      [5, 'e2e', 'queued', `${site}/5/job/3`],
      [6, 'scan', 'cancelled', `${site}/6/job/1`]
    ]);
  });

  it('a rerun counts by its latest attempt', () => {
    const { rows, listed } = read([
      {
        ...release,
        conclusion: 'success',
        jobs: [done('site', 'success')],
        replaced: [done('site', 'failure')]
      },
      {
        id: 7,
        workflow: 70,
        conclusion: 'failure',
        jobs: [done('api', 'success'), done('web', 'failure')],
        replaced: [done('api', 'failure')]
      }
    ]);
    assert.deepEqual(rows[0], { sha: tip, runs: 2 });
    assert.deepEqual(listed, [[7, 'web', 'failure', `${site}/7/job/2`]]);
  });

  it('a run without a job to show is linked itself', () => {
    const { listed } = read([
      { id: 8, workflow: 80, conclusion: 'startup_failure' },
      { id: 9, workflow: 81, status: 'queued', conclusion: null },
      { ...green, id: 11, status: 'in_progress', conclusion: null }
    ]);
    assert.deepEqual(listed, [
      [8, null, 'startup_failure', `${site}/8`],
      [9, null, 'queued', `${site}/9`],
      [11, null, 'in_progress', `${site}/11`]
    ]);
  });

  it('a promoted commit behind the tip adds the workflows that did not run again', () => {
    const runs: Run[] = [
      green,
      { id: 21, workflow: 10, conclusion: 'failure', sha: promoted },
      { ...release, sha: promoted }
    ];
    const { rows, listed } = read(runs, { after: promoted });
    assert.deepEqual(
      rows.filter((row) => !row.run),
      [
        { sha: tip, runs: 1 },
        { sha: promoted, runs: 2 }
      ]
    );
    assert.deepEqual(listed, [[2, 'site', 'failure', `${site}/2/job/3`]]);
    assert.deepEqual(read(runs).listed, []);
    assert.equal(read(runs, { after: tip }).rows.length, 1);
  });

  it('runs that cannot be read are unknown, and no run is no green', () => {
    const refused = read([release], {
      refused: '^actions/runs$',
      after: promoted
    });
    assert.deepEqual(refused.rows, [
      { sha: tip, unknown: true },
      { sha: promoted, unknown: true }
    ]);
    assert.match(refused.said, /HTTP 403/);
    assert.deepEqual(read([]).rows, [{ sha: tip, runs: 0 }]);
    // The run is known to have failed even where its jobs are not.
    const jobless = read([release], { refused: '/jobs$' });
    assert.deepEqual(jobless.listed, [[2, null, 'failure', `${site}/2`]]);
    assert.match(jobless.said, /HTTP 403/);
  });

  it('before the merge only a failure the human has not seen asks again', () => {
    const running: Run = {
      ...release,
      status: 'in_progress',
      conclusion: null,
      jobs: [live('site')]
    };
    const again = (shown: Run[], now: Run[], refused?: string) =>
      read(now, {
        shown: read(shown).rows,
        refused,
        step: 'rows=$(push_runs)\nnew_failures'
      }).listed.map(([run, job, state]) => [run, job, state]);
    const failure = [[2, 'site', 'failure']];
    assert.deepEqual(again([green], [green, release]), failure);
    assert.deepEqual(again([running], [release]), failure);
    assert.deepEqual(again([], [release]), failure);
    const second = {
      ...release,
      jobs: [done('site', 'failure'), done('publish', 'failure')]
    };
    assert.deepEqual(again([release], [second]), [[2, 'publish', 'failure']]);
    for (const [shown, now, refused] of [
      [running, running],
      [release, release],
      [release, running],
      [running, green],
      [release, green],
      [release, release, '^actions/runs$'],
      [release, release, '/jobs$']
    ] as [Run, Run, string?][])
      assert.deepEqual(again([shown], [now], refused), []);
  });
});
