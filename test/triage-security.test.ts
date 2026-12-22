import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  mkdtempDisposableSync,
  readFileSync,
  readdirSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ROOT, copyStandalone } from './helpers.ts';

const reader = join(ROOT, 'skills/repo/triage-security/templates/alerts.py');
const root = 'repos/acme/app';
const head = 'a'.repeat(40);
const ref = 'refs/heads/stable';
const dep = 'dependabot/alerts?state=open&per_page=100';
const code =
  'code-scanning/alerts?state=open&ref=refs%2Fheads%2Fstable&per_page=100';
const secret =
  'secret-scanning/alerts?state=open&hide_secret=true&per_page=100';
const stored =
  'code-scanning/analyses?ref=refs%2Fheads%2Fstable&tool_name=CodeQL&per_page=100';
const work = 'issues?state=all&per_page=100';
const privateMarker = 'NEVER_EMIT_THIS';
const project = {
  id: 21,
  full_name: 'acme/app',
  html_url: 'https://github.com/acme/app',
  default_branch: 'stable'
};
const alert = (number: number) => ({
  number,
  state: 'open',
  description: privateMarker,
  dependency: {
    package: { name: 'sample', ecosystem: 'npm' },
    scope: 'development',
    manifest_path: privateMarker
  },
  security_advisory: {
    ghsa_id: 'GHSA-2222-3333-4444',
    severity: 'high',
    summary: privateMarker
  },
  security_vulnerability: {
    first_patched_version: number === 1 ? null : { identifier: '2.0.0' }
  }
});
const analysis = (id: number, category: string, error: string) => ({
  id,
  category,
  ref,
  tool: { name: 'CodeQL' },
  error,
  created_at: `2026-03-0${id}T01:00:00Z`,
  commit_sha: head
});

function response(data: unknown, next?: string, status = 200, header = '') {
  const link = next
    ? `Link: <https://api.github.com/repositories/21/ignored?${next}>; rel="next"\n`
    : '';
  return `HTTP/2.0 ${status} TEST\n${header}${link}\n${JSON.stringify(data)}`;
}

const denied = response({ message: privateMarker }, undefined, 403);
const failed = response({ message: privateMarker }, undefined, 503);

// Fake clients accept only the two Git reads and the exact GET endpoints of a
// world. Any location request, unredacted page, write or scan fails the test.
function inspect(
  pages: Record<string, string>,
  options: {
    detail?: boolean;
    otherForge?: boolean;
    moved?: boolean;
    disabled?: boolean;
    diagnostic?: string;
    missing?: boolean;
    script?: string;
    error?: string;
  } = {}
) {
  using box = mkdtempDisposableSync(join(tmpdir(), 'alerts-'));
  const dir = box.path;
  const host = options.otherForge ? 'gitlab.com' : 'github.com';
  const client = (name: string, body: string) =>
    writeFileSync(
      join(dir, name),
      `#!/bin/sh\nset -eu\nprintf '%s\\n' "${name} $*" >> calls\n${body}\n`,
      { mode: 0o755 }
    );
  client(
    'git',
    `test "$*" = "remote get-url --all -- origin"\necho git@${host}:acme/app.git`
  );
  client('glab', 'exit 1');
  const replies: Record<string, string> = {
    [root]: response(
      options.disabled
        ? {
            ...project,
            security_and_analysis: { secret_scanning: { status: 'disabled' } }
          }
        : project
    ),
    [root + '/git/ref/heads/stable']: response({ ref, object: { sha: head } }),
    ...(options.moved
      ? {
          [root + '/git/ref/heads/next']: response({
            ref: 'refs/heads/next',
            object: { sha: head }
          })
        }
      : {}),
    ...Object.fromEntries(
      Object.entries(pages).map(([k, v]) => [root + '/' + k, v])
    )
  };
  const emit = (value: string) => `printf '%s\\n' '${value}'`;
  client(
    options.missing ? 'unused' : 'gh',
    `
    test "$1 $2 $3 $4 $5 $6" = "api --hostname github.com --method GET --include"
    test "$#" -eq 7
    test -z "\${GH_DEBUG-}\${DEBUG-}"
    echo ${privateMarker} >&2
    ${options.error ? `echo '${options.error}' >&2; exit 1` : ''}
    ${
      options.moved
        ? `if [ "$7" = "${root}" ] && grep -q 'code-scanning/analyses' calls; then
      ${emit(response({ ...project, default_branch: 'next' }))}
      exit
    fi`
        : ''
    }
    case "$7" in
      ${Object.entries(replies)
        .map(
          ([endpoint, body]) =>
            `'${endpoint}') ${emit(body)}; exit ${body.startsWith('HTTP/2.0 200') ? 0 : 1} ;;`
        )
        .join('\n')}
      *) echo forbidden >> calls; exit 1 ;;
    esac
  `
  );
  const result = spawnSync(
    options.missing
      ? execFileSync('sh', ['-c', 'command -v python3'], {
          encoding: 'utf8'
        }).trim()
      : 'python3',
    [
      '-I',
      '-B',
      options.script ?? reader,
      'origin',
      host,
      ...(options.detail ? ['--protected'] : []),
      ...(options.diagnostic ? ['--private-diagnostics'] : [])
    ],
    {
      cwd: dir,
      encoding: 'utf8',
      env: {
        PATH: options.missing ? dir : dir + ':' + process.env.PATH,
        HOME: dir,
        DEBUG: '1',
        GH_DEBUG: 'api'
      }
    }
  );
  const calls = readFileSync(join(dir, 'calls'), 'utf8');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, options.diagnostic ?? '');
  assert.doesNotMatch(
    calls + result.stdout + result.stderr,
    /NEVER_EMIT_THIS|glab |forbidden/
  );
  assert.deepEqual(
    readdirSync(dir).sort(),
    ['calls', 'git', 'glab', options.missing ? 'unused' : 'gh'].sort()
  );
  return { data: JSON.parse(result.stdout), calls };
}

test('standalone private remedies keep held counts, requests and aggregate disclosure unchanged', () => {
  using box = mkdtempDisposableSync(join(tmpdir(), 'reader-'));
  const skill = join(box.path, 'triage-security');
  copyStandalone('repo/triage-security', skill);
  const script = join(skill, 'templates/alerts.py');
  const failure = (status: number, header = '') =>
    response(
      { message: privateMarker + ' (HTTP 404)' },
      undefined,
      status,
      header
    );
  const pages = {
    [dep]: failure(401),
    [code]: denied,
    [secret]: failure(404),
    [stored]: failure(429, 'X-RateLimit-Reset: 1893456000\r\n')
  };
  const silent = inspect(pages, { script });
  assert.equal(silent.data.outcome, 'held');
  assert.deepEqual(
    inspect(pages, {
      script,
      diagnostic:
        'gh CLI: 401, authenticate\ngh CLI: 403, request permission\n' +
        'gh CLI: 404 absent or hidden, check path and access\ngh CLI: rate limited, wait for reset 1893456000\n'
    }),
    silent
  );
  const limited = inspect(
    {
      ...pages,
      [dep]: failure(
        403,
        'X-RateLimit-Remaining: 0\nX-RateLimit-Reset: 1893456000private\n'
      ),
      [code]: failure(403, 'Retry-After: 30\nX-RateLimit-Reset: 1893456001\n'),
      [secret]: response([]),
      [stored]: response([])
    },
    {
      script,
      diagnostic:
        'gh CLI: rate limited, wait for reset\ngh CLI: rate limited, wait for reset 1893456001\n'
    }
  );
  assert.equal(limited.data.dependabot, 'unknown');
  assert.equal(limited.data.outcome, 'unchanged');
  for (const [error, remedy] of [
    ['not logged in', 'no login, authenticate'],
    [
      'connection refused https://private.example/404',
      'unknown state, check network'
    ]
  ] as const) {
    const result = inspect(
      {},
      { script, error, diagnostic: 'gh CLI: ' + remedy + '\n' }
    );
    assert.equal(result.data.outcome, 'failed');
    assert.equal(result.calls.match(/^gh /gm)?.length, 1);
  }
  const missing = inspect(
    {},
    { script, missing: true, diagnostic: 'Install missing gh\n' }
  );
  assert.equal(missing.data.outcome, 'held');
  assert.equal(missing.data.dependabot, 'unknown');
});

test('complete lists use the default branch and keep the latest stored CodeQL error at zero alerts', () => {
  const { data, calls } = inspect({
    [dep]: response([]),
    [code]: response([]),
    [secret]: response([]),
    [stored]: response(
      [analysis(4, privateMarker + 'A', privateMarker)],
      'page=2'
    ),
    [stored + '&page=2']: response([
      analysis(3, privateMarker + 'A', ''),
      analysis(2, privateMarker + 'B', ''),
      analysis(1, privateMarker + 'B', privateMarker)
    ])
  });
  assert.equal(
    calls.split('\n').filter((line) => line.startsWith('gh ')).length,
    9
  );
  assert.deepEqual(data, {
    binding: data.binding,
    dependabot: 0,
    no_fix: 0,
    no_pr: 0,
    'code-scanning': 0,
    'secret-scanning': 0,
    outcome: 'unchanged',
    codeql: {
      C1: { state: 'error', current: true },
      C2: { state: 'ok', current: true }
    }
  });
});

test('paginate with server redaction on every page, retaining no secret or diagnostic fields', () => {
  const opened = {
    state: 'open',
    secret: '*****',
    secret_type: privateMarker,
    locations_url: privateMarker
  };
  const records = {
    [dep]: response([alert(1)], 'after=next'),
    [dep + '&after=next']: response([alert(2)]),
    [code]: response([
      {
        number: 3,
        state: 'open',
        tool: { name: privateMarker },
        rule: {
          id: privateMarker,
          security_severity_level: 'low',
          description: privateMarker
        },
        most_recent_instance: { ref, message: privateMarker }
      }
    ]),
    [secret]: response([{ number: 41, ...opened }], 'page=2'),
    [secret + '&page=2']: response([{ number: 42, ...opened }]),
    [stored]: denied
  };
  const safe = inspect(records);
  assert.deepEqual(safe.data, {
    binding: safe.data.binding,
    dependabot: 2,
    no_fix: 1,
    no_pr: 'unknown',
    'code-scanning': 1,
    'secret-scanning': 2,
    outcome: 'unchanged',
    codeql: 'unknown'
  });
  const { data } = inspect(
    {
      ...records,
      [work]: response([
        {
          number: 77,
          state: 'open',
          title: 'Bump sample',
          body: privateMarker,
          pull_request: {}
        },
        {
          number: 78,
          state: 'closed',
          title: privateMarker,
          body: '/acme/app/security/code-scanning/3'
        },
        {
          number: 79,
          state: 'open',
          title: privateMarker,
          body: '/acme/app/security/code-scanning/30'
        }
      ])
    },
    { detail: true }
  );
  const target = { id: 21, host: 'github.com', ref, head };
  assert.deepEqual(data.target, target);
  assert.match(safe.data.binding, /^[a-f0-9]{64}$/);
  assert.equal(safe.data.binding, data.binding);
  assert.equal(data.details['code-scanning'][3].group, 1);
  // A real aggregate handoff must be accepted without a second forge read.
  const source = readFileSync(
    join(ROOT, 'skills/repo/merge-deps/REFERENCE.md'),
    'utf8'
  );
  const recipe = source
    .split('# advisories:begin')[1]!
    .split('# advisories:end')[0]!;
  const handoff = (aggregate: typeof safe.data) =>
    spawnSync(
      'bash',
      [
        '-uc',
        "gh() { echo '[[]]'; }\n" + recipe + '\nprintf "%s" "$advisories"'
      ],
      {
        env: {
          PATH: process.env.PATH,
          host: target.host,
          repository: project.full_name,
          snapshot: JSON.stringify({
            binding: aggregate.binding,
            dependabot: aggregate.dependabot,
            no_fix: aggregate.no_fix,
            no_pr: aggregate.no_pr
          }),
          binding: JSON.stringify(target)
        },
        encoding: 'utf8'
      }
    );
  const empty = inspect({
    [dep]: response([]),
    [code]: denied,
    [secret]: denied,
    [stored]: denied
  });
  const result = handoff(empty.data);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    reused: 0,
    no_pr: 0,
    no_fix: 0
  });
  assert.equal(handoff(safe.data).stdout, 'unknown');
  const stale = inspect({
    [dep]: response([], undefined, 200, 'Age: 86400\n'),
    [code]: denied,
    [secret]: denied,
    [stored]: denied
  });
  assert.equal(stale.data.dependabot, 'unknown');
  assert.equal(handoff(stale.data).stdout, 'unknown');
  assert.equal(data.details['secret-scanning'], undefined);
  assert.equal(data.details.dependabot[1].fix, null);
  assert.equal(data.details.dependabot[2].fix, '2.0.0');
  assert.deepEqual(data.candidates.dependabot[1], [
    { kind: 'pr', number: 77, state: 'open' }
  ]);
  assert.deepEqual(data.candidates['code-scanning'][3], [
    { kind: 'issue', number: 78, state: 'closed' }
  ]);
});

test('failed later pages, conflicting IDs and unavailable redaction never yield a partial count', () => {
  const { data } = inspect(
    {
      [dep]: response([alert(1)], 'page=2'),
      [dep + '&page=2']: failed,
      [code]: response([], undefined, 200, 'Age: 86400\n'),
      [secret]: response([
        { state: 'open', number: 77, secret: privateMarker }
      ]),
      [stored]: response([])
    },
    { detail: true }
  );
  assert.equal(data.outcome, 'failed');
  assert.deepEqual(data.details, {});
  for (const key of [
    'dependabot',
    'code-scanning',
    'secret-scanning',
    'codeql'
  ])
    assert.equal(data[key], 'unknown');
  const partial = inspect({
    [dep]: response([alert(1), alert(1)]),
    [code]: response([]),
    [secret]: denied,
    [stored]: failed
  });
  assert.equal(partial.data.outcome, 'unchanged');
  assert.equal(partial.data.dependabot, 'unknown');
  const skipped = inspect({
    [dep]: response([alert(1)], 'page=3'),
    [dep + '&page=3']: response([alert(2)]),
    [code]: denied,
    [secret]: denied,
    [stored]: denied
  });
  assert.equal(skipped.data.dependabot, 'unknown');
  assert.equal(skipped.data.outcome, 'failed');
  const inconsistent = inspect({
    [dep]: response([], 'page=3').replace('rel="next"', 'rel="last"'),
    [code]: denied,
    [secret]: denied,
    [stored]: response([analysis(1, 'A', ''), analysis(1, 'A', privateMarker)])
  });
  assert.equal(inconsistent.data.dependabot, 'unknown');
  assert.equal(inconsistent.data.codeql, 'unknown');
});

test('missing permissions hold upkeep, changed default invalidates counts and unsupported forges get no calls', () => {
  const blocked = inspect({
    [dep]: denied,
    [code]: denied,
    [secret]: denied,
    [stored]: denied
  });
  assert.equal(blocked.data.outcome, 'held');
  const disabled = inspect(
    {
      [dep]: denied,
      [code]: denied,
      [secret]: response([]),
      [stored]: denied
    },
    { disabled: true }
  );
  assert.equal(disabled.data.outcome, 'held');
  assert.equal(disabled.data['secret-scanning'], 'unknown');
  assert.doesNotMatch(disabled.calls, /secret-scanning/);
  const stale = inspect(
    {
      [dep]: response([]),
      [code]: response([]),
      [secret]: response([]),
      [stored]: response([])
    },
    { moved: true }
  );
  assert.equal(stale.data.outcome, 'failed');
  assert.equal(stale.data.dependabot, 'unknown');
  const unsupported = inspect({}, { otherForge: true });
  assert.equal(unsupported.data.outcome, 'held');
  assert.doesNotMatch(unsupported.calls, /gh /);
});

test('a later duplicate or unavailable work history cannot look like empty coverage', () => {
  const pages = {
    [dep]: response([alert(1)]),
    [code]: denied,
    [secret]: denied,
    [stored]: denied
  };
  const { data } = inspect(
    {
      ...pages,
      [work]: response(
        [{ number: 5, state: 'closed', title: 'unrelated', body: null }],
        'page=2'
      ),
      [work + '&page=2']: response([
        {
          number: 8,
          state: 'closed',
          title: 'GHSA-2222-3333-4444',
          body: privateMarker
        }
      ])
    },
    { detail: true }
  );
  assert.deepEqual(data.candidates.dependabot[1], [
    { number: 8, kind: 'issue', state: 'closed' }
  ]);
  const repeat = [
    { number: 5, state: 'closed', title: 'unrelated', body: null }
  ];
  assert.equal(
    inspect(
      {
        ...pages,
        [work]: response(repeat, 'page=2'),
        [work + '&page=2']: response(repeat)
      },
      { detail: true }
    ).data.candidates,
    'unknown'
  );
  assert.equal(
    inspect({ ...pages, [work]: failed }, { detail: true }).data.candidates,
    'unknown'
  );
});
