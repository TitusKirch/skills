// Resolver tests stop at project identity. Exercise the printed checks and the
// actual tracker/PR commands across the gap between preview and a lost reply.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { finish } from './fixtures/finish.ts';
import { ROOT, forgeIdentity, resolve, sandbox } from './helpers.ts';

const host = 'ghe.example.test:8443';
const repo = 'octo/kit';
const qualified = `${host}/${repo}`;
const resolver = join(ROOT, 'scripts/resolve-config.sh');
const target = ['--forge', '--remote', 'origin', '--provider'];
const read = (file: string) => readFileSync(join(ROOT, file), 'utf8');
const [bind, guard] = Array.from(
  read('scripts/forge-block.md').matchAll(/^```sh\n([\s\S]*?)^```/gm),
  (match) => match[1]
);
const tracker = read('skills/work/issue/trackers/github.md');
const recover = tracker
  .split('# github-recover:begin')[1]!
  .split('# github-recover:end')[0]!;
const matchPages = recover.split('# match-pages')[1]!;
const create = /\bgh issue create [^`]+/
  .exec(read('skills/work/issue/trackers/github.md'))![0]
  .split(' [')[0]!
  .replace('<t>', '"$title"')
  .replace('<f>', '"$file"');
const edit = /\bgh pr edit [^`]+/
  .exec(read('skills/repo/pull-request/REFERENCE.md'))![0]
  .replace('<n>', '9')
  .replace('<f>', '"$file"');

const tools = ['sh', 'git', 'jq', 'cat', 'sed', 'grep'].map(
  (tool) =>
    [
      tool,
      execFileSync('sh', ['-c', 'command -v "$1"', 'find', tool], {
        encoding: 'utf8'
      }).trim()
    ] as const
);

function commitPolicy(repoDir: string) {
  execFileSync('git', ['add', '--', '.tituskirch-skills.json'], {
    cwd: repoDir
  });
  execFileSync(
    'git',
    [
      '-c',
      'user.name=Tester',
      '-c',
      'user.email=test@example.test',
      '-c',
      'commit.gpgsign=false',
      'commit',
      '-qm',
      'Set tracker policy'
    ],
    { cwd: repoDir }
  );
}

function fixture(t: TestContext) {
  const box = sandbox(null);
  t.after(box.cleanup);
  const bin = join(box.repo, 'bin');
  mkdirSync(bin);
  for (const [tool, path] of tools) symlinkSync(path, join(bin, tool));
  execFileSync(
    'git',
    ['remote', 'add', 'origin', `https://user:PRIVATE@${qualified}.git`],
    { cwd: box.repo }
  );
  const env = {
    PATH: bin,
    HOME: box.repo,
    GH_HOST: 'other.test',
    GH_REPO: 'other/wrong',
    GH_ENTERPRISE_TOKEN: 'PRIVATE'
  };
  const stub = (tool: string, script: string) =>
    writeFileSync(
      join(bin, tool),
      `#!/bin/sh
echo "${tool} $*" >>calls
${script}
exit 99
`,
      { mode: 0o755 }
    );
  for (const other of ['curl', 'glab', 'wget']) stub(other, '');
  const file = (name: string, body: string) =>
    writeFileSync(join(box.repo, name), body);
  const log = () =>
    readFileSync(join(box.repo, 'calls'), 'utf8')
      .trim()
      .split('\n')
      .filter(Boolean);
  file('calls', '');
  return { box, env, stub, file, log };
}

test('GitHub failures preserve a safe cause and exit 16 without trying another client', (t) => {
  const { box, env, stub, log, file } = fixture(t);
  for (const [failure, remedy] of [
    ['', /install missing gh/i],
    ['please run: gh auth login', /authenticate/],
    [
      'gh: To use GitHub CLI in automation, set the GH_TOKEN environment variable.',
      /authenticate/
    ],
    [
      'gh: To use GitHub CLI in a GitHub Actions workflow, set the GH_TOKEN environment variable.',
      /authenticate/
    ],
    ['Bad credentials (HTTP 401)', /authenticate/],
    ['HTTP 403: Resource not accessible by integration', /403.*permission/],
    ['HTTP 403\nX-RateLimit-Reset: 1800000000', /403.*permission/],
    ['HTTP 404', /404.*absent.*hidden/],
    [
      'HTTP 403: API rate limit exceeded\nX-RateLimit-Reset: 1800000000',
      /rate limited.*1800000000/
    ],
    [
      'gh: You have exceeded a secondary rate limit. Please wait a few minutes before you try again. (HTTP 403)',
      /rate limited.*reset/
    ],
    ['HTTP 403\nRetry-After: 30', /rate limited.*reset/],
    ['HTTP 429', /rate limited.*reset/],
    [
      'Get "https://api.github.com/repos/octo/404": dial tcp: i/o timeout',
      /unknown state.*network/
    ],
    ['gh: request failed (HTTP 403)', /403.*permission/],
    ['gh: unauthenticated path (HTTP 404)', /404.*absent.*hidden/],
    [
      'Get "https://api.github.com/repos/octo/unauthenticated": dial tcp: i/o timeout',
      /unknown state.*network/
    ],
    [
      'Get "https://api.github.com/repos/octo/rate-limited": dial tcp: i/o timeout',
      /unknown state.*network/
    ],
    ['HTTP/2 401 Unauthorized', /authenticate/],
    ['dial tcp: timeout', /unknown state.*network/]
  ] as const) {
    file('calls', '');
    if (failure)
      stub(
        'gh',
        'echo "$GH_ENTERPRISE_TOKEN REDACT"\necho "$FAILURE" >&2\nexit 1'
      );
    const run = resolve(box, { ...env, FAILURE: failure }, resolver, [
      ...target,
      'github'
    ]);
    assert.equal(run.status, 16, run.stderr);
    assert.match(run.stderr, remedy);
    assert.doesNotMatch(run.stdout + run.stderr, /PRIVATE|REDACT/);
    assert.deepEqual(log(), failure ? [project] : []);
  }
});

const project = `gh api repos/${repo} --hostname ${host}`;
test('successful resolution keeps CLI warnings out of project JSON and diagnostics', (t) => {
  const { box, env, stub, log } = fixture(t);
  stub(
    'gh',
    `echo "PRIVATE warning" >&2\n${forgeIdentity('github', [qualified])}`
  );
  const run = resolve(box, env, resolver, [...target, 'github']);
  assert.equal(run.status, 0, run.stderr);
  assert.doesNotMatch(run.stdout + run.stderr, /PRIVATE/);
  assert.equal(JSON.parse(run.stdout).qualified, qualified);
  assert.deepEqual(log(), [project]);
});

const actor = `gh api --hostname ${host} user`;
const check = `gh api --hostname ${host} repos/${repo}`;
test('manifest discovery uses the GitHub identity approved by the caller', (t) => {
  const { box, env, stub, file, log } = fixture(t);
  const manifest = read('skills/repo/sync-manifest-links/REFERENCE.md')
    .split('# manifest-origin:begin')[1]!
    .split('# manifest-origin:end')[0]!;
  file(
    'recipe',
    manifest.replaceAll('$skill/templates/resolve-config.sh', '$resolver')
  );
  stub(
    'gh',
    `${forgeIdentity('github', [qualified])}
case "gh $*" in
  '${actor}') echo '{"id":7,"login":"octo"}'; exit 0 ;;
esac`
  );
  const call = (expected: string) =>
    resolve(
      box,
      {
        ...env,
        resolver,
        forge_provider: 'github',
        manifest_account: expected
      },
      'recipe'
    );
  const same = call(`${host}/7`);
  assert.equal(same.status, 0, same.stderr);
  assert.equal(same.stdout.trim(), `https://${qualified}`);
  assert.deepEqual(log(), [project, actor]);
  for (const other of [`${host}/8`, 'other.test/7']) {
    const run = call(other);
    assert.notEqual(run.status, 0);
    assert.equal(run.stdout, '');
  }
});

const post = `gh issue create --repo ${qualified} --title Fix it --body-file draft`;
const pages = `gh api --hostname ${host} --paginate repos/${repo}/issues?state=all`;
const body = 'A fix\n';
const issueUrl = (n: number) => `https://${qualified}/issues/${n}`;
const issue = {
  number: 31,
  html_url: issueUrl(31),
  user: { id: 7 },
  title: 'Fix it',
  body,
  state: 'closed'
};

async function write(
  t: TestContext,
  mode: string,
  command = `${create} || {\n${recover}\n}`
) {
  const { box, env, stub, file, log } = fixture(t);
  file('draft', body);
  stub(
    'gh',
    `${forgeIdentity('github', [qualified])}
case "gh $*" in
  '${actor}')
    id=7
    if test -f preview && test "$mode" = drift; then id=8; fi
    if test -f created && test "$mode" = switched; then id=8; fi
    if test "$mode" = unknown; then id=null; fi
    printf '{"login":"octo","id":%s}\\n' "$id" ;;
  '${check}')
    id=1
    if test "$mode" = moved; then id=2; fi
    printf '{"id":%s,"full_name":"${repo}","html_url":"https://${qualified}"}\\n' "$id" ;;
  '${post}')
    printf '%s\\n' '${JSON.stringify([issue])}' >>created
    case "$mode" in lost|multiple|partial|switched|redirect|absent|moved-item|repeated) exit 1 ;; esac
    echo https://${qualified}/issues/31 ;;
  'gh pr edit --repo ${qualified} 9 --body-file draft')
    jq -n --rawfile b draft '{number:9,body:$b}' >edited
    echo https://${qualified}/pull/9 ;;
  '${check}/issues/31')
    case "$mode" in
      unreadable) exit 1 ;;
      wrong-user) jq '.[0]|.user.id=8' created ;;
      wrong-title) jq '.[0]|.title="Other"' created ;;
      *) jq '.[0]' created ;;
    esac ;;
  '${check}/pulls/9')
    case "$mode" in
      unreadable) exit 1 ;;
      stale) jq '.body="Previous"' edited ;;
      *) cat edited ;;
    esac ;;
  '${pages}')
    printf '%s\\n' '${JSON.stringify([
      { ...issue, number: 21, html_url: issueUrl(21), user: { id: 8 } },
      { ...issue, number: 22, html_url: issueUrl(22), title: 'other' },
      { ...issue, number: 23, html_url: issueUrl(23), body: 'A fix' },
      {
        ...issue,
        number: 24,
        html_url: `https://${qualified}/pull/24`,
        pull_request: { html_url: `https://${qualified}/pull/24` }
      }
    ])}'
    case "$mode" in
      redirect) jq '.[0].html_url="https://else.test/o/r/issues/31"' created ;;
      absent) jq 'del(.[0].html_url)' created ;;
      moved-item) jq '.[0].html_url="${issueUrl(11)}"' created ;;
      repeated) jq '.+[.[0]|.number=21|.html_url="${issueUrl(21)}"|.body="no"]' created ;;
      *) cat created ;;
    esac
    case "$mode" in
      multiple) printf '%s\\n' '${JSON.stringify([{ ...issue, number: 32, html_url: issueUrl(32) }])}' ;;
      partial) exit 1 ;;
    esac ;;
  *) exit 99 ;;
esac
exit 0`
  );
  file(
    'recipe',
    `set -e
destination=$(sh "$resolver" --forge --remote origin --provider github)
host=$(echo "$destination" | jq -er .host)
repository=$(echo "$destination" | jq -er .repository)
qualified=$(echo "$destination" | jq -er .qualified)
title="Fix it"
file=draft
${bind}
printf '%s\\n' "$bound" >preview
sh "$resolver" --forge --remote origin --provider github --expect "$destination" >/dev/null
${guard}
case "$mode" in
  lost|multiple|partial|switched|redirect|absent|moved-item|repeated)
    ${command}
    ;;
  *)
    reply=$(${command === edit ? edit : create}) || exit 1
    same_github || exit 1
    number=\${reply##*/}
    test "$reply" = "https://$qualified/${command === edit ? 'pull' : 'issues'}/$number" || exit 1
    record=$(gh api --hostname "$host" "repos/$repository/${command === edit ? 'pulls' : 'issues'}/$number") || exit 1
    printf '%s\\n' "$record" | jq -e --argjson n "$number" --rawfile b "$file" --arg t "$title" --argjson a "$bound" '
      .body==$b and .number==$n and ${command === edit ? '$n==9' : '.user.id==$a.id and .title==$t'}
    ' >/dev/null || exit 1 ;;
esac
`
  );
  const run = await finish('sh', ['recipe'], {
    cwd: box.repo,
    env: {
      ...env,
      XDG_CONFIG_HOME: box.xdg,
      resolver,
      mode,
      approved: mode === 'dry' ? 'no' : 'yes'
    }
  });
  return {
    ...run,
    calls: log(),
    read: (name: string) => readFileSync(join(box.repo, name), 'utf8')
  };
}

// Every mode has its own fixture, so they need not wait for each other.
const each = (modes: string[], check: (mode: string) => Promise<void>) =>
  Promise.all(modes.map(check));

test('an approved issue and related PR edit recheck both identities on the selected host', async (t) => {
  const opened = await write(t, 'ok');
  assert.equal(opened.status, 0, opened.stderr);
  assert.deepEqual(JSON.parse(opened.read('preview')), {
    host,
    id: 7,
    login: 'octo'
  });
  assert.deepEqual(opened.calls, [
    project,
    actor,
    check,
    actor,
    post,
    check,
    actor,
    `${check}/issues/31`
  ]);
  const edited = await write(t, 'ok', edit);
  assert.equal(edited.status, 0, edited.stderr);
  assert.deepEqual(edited.calls, [
    project,
    actor,
    check,
    actor,
    `gh pr edit --repo ${qualified} 9 --body-file draft`,
    check,
    actor,
    `${check}/pulls/9`
  ]);
});

test('successful replies alone cannot confirm a write', async (t) => {
  await each(['unreadable', 'wrong-user', 'wrong-title'], async (mode) => {
    const run = await write(t, mode);
    assert.notEqual(run.status, 0);
    assert.equal(run.calls.at(-1), `${check}/issues/31`);
    assert.equal(run.calls.filter((call) => call === post).length, 1);
  });
  await each(['unreadable', 'stale'], async (mode) => {
    const run = await write(t, mode, edit);
    assert.notEqual(run.status, 0);
    assert.equal(run.calls.at(-1), `${check}/pulls/9`);
    assert.equal(
      run.calls.filter((call) => call.startsWith('gh pr edit ')).length,
      1
    );
  });
});

test('dry run, same-login account drift, unknown actor and repo replacement stop before writing', async (t) => {
  await each(['dry', 'drift', 'unknown', 'moved'], async (mode) => {
    const run = await write(t, mode);
    assert.notEqual(run.status, 0, mode);
    assert.deepEqual(
      run.calls,
      [project, actor, check, actor].slice(
        0,
        mode === 'unknown' ? 2 : mode === 'moved' ? 3 : 4
      )
    );
  });
});

test('lost reply finds the closed issue on the next page, ambiguous or incomplete reads stop', async (t) => {
  await each(
    [
      'lost',
      'multiple',
      'partial',
      'switched',
      'redirect',
      'absent',
      'moved-item',
      'repeated'
    ],
    async (mode) => {
      const run = await write(t, mode);
      assert.equal(run.status === 0, mode === 'lost', run.stderr);
      assert.equal(run.stdout, mode === 'lost' ? '31\n' : '');
      assert.equal(run.read('created'), JSON.stringify([issue]) + '\n');
      const reads = [project, actor, check, actor, post, check, actor];
      if (mode !== 'switched') reads.push(pages);
      assert.deepEqual(run.calls, reads);
    }
  );
});

test('an uncertain collection comment is recovered under its original account and target', (t) => {
  const recover = read('skills/work/review-issue/trackers/github.md')
    .split('# hint-comment-recovery:begin')[1]!
    .split('# hint-comment-recovery:end')[0];
  const { box, file, env, stub, log } = fixture(t);
  const target = `gh api --hostname ${host} --paginate repos/${repo}/issues/53/comments`;
  const entry = '- [ ] hint · from #42 at ' + 'c'.repeat(40);
  const comment = (id: number) => ({
    id,
    html_url: issueUrl(53) + '#issuecomment-' + id,
    user: { id: 7 },
    body: entry
  });
  const found = comment(21);
  file('entry', entry);
  file(
    'recipe',
    `set -e
destination=$(sh "$resolver" --forge --remote origin --provider github)
host=${host}
repository=${repo}
c=53
file=entry
${bind}
${guard!.split('same_github && [')[0]}
${recover}`
  );
  stub(
    'gh',
    `${forgeIdentity('github', [qualified])}
case "gh $*" in
  '${actor}') echo '{"id":7,"login":"octo"}' ;;
  '${check}') echo '{"id":1,"full_name":"${repo}","html_url":"https://${qualified}"}' ;;
  '${target}') cat response; [ "$mode" != partial ] || exit 1 ;;
  *) exit 99 ;;
esac
exit 0`
  );
  for (const [mode, second] of [
    ['once', [found]],
    ['partial', [found]],
    ['none', []],
    ['duplicate', [found, comment(22)]],
    [
      'redirect',
      [
        {
          ...found,
          html_url: 'https://else.test/o/r/issues/88#issuecomment-21'
        }
      ]
    ],
    ['moved', [{ ...found, html_url: issueUrl(88) + '#issuecomment-21' }]],
    ['wrong-id', [{ ...found, html_url: comment(22).html_url }]],
    ['absent', [{ ...found, html_url: undefined }]],
    ['repeated', [found, { ...comment(2), body: 'no' }]],
    ['unknown', [found, { id: 23 }]]
  ] as const) {
    file('calls', '');
    file(
      'response',
      [
        JSON.stringify([
          { ...comment(1), user: { id: 8 } },
          { ...comment(2), body: entry + '!' }
        ]),
        JSON.stringify(second)
      ].join('\n')
    );
    const run = resolve(box, { ...env, mode, resolver }, 'recipe');
    assert.equal(run.status === 0, mode === 'once', run.stderr);
    assert.equal(run.stdout, mode === 'once' ? '21\n' : '');
    assert.deepEqual(log(), [project, actor, check, actor, target]);
  }
});

test('the issue tracker still selects Linear and local without probing, and GitLab uses glab', (t) => {
  const { box, env, file, stub, log } = fixture(t);
  stub('gh', '');
  stub('glab', forgeIdentity('gitlab', [qualified]));
  const select = [
    ...read('skills/work/issue/REFERENCE.md').matchAll(
      /^```bash\n([\s\S]*?)^```/gm
    )
  ].find((m) => m[1]?.includes('.issue.tracker'))![1];
  file(
    'select',
    `resolved=$(sh "$resolver") || exit 1
${select}
echo "$tracker"`
  );
  for (const tracker of ['local', 'linear', 'gitlab']) {
    file('.tituskirch-skills.json', JSON.stringify({ issue: { tracker } }));
    commitPolicy(box.repo);
    const result = resolve(box, { ...env, resolver }, 'select');
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), tracker, result.stderr);
  }
  assert.deepEqual(log(), []);
  const result = resolve(box, env, resolver, [...target, 'gitlab']);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).provider, 'gitlab');
  assert.deepEqual(log(), [
    `glab auth status --hostname ${host}`,
    `glab api projects/octo%2Fkit --hostname ${host}`
  ]);
});

const nativeRepo = {
  id: 1,
  fork: false,
  full_name: repo,
  html_url: `https://${qualified}`,
  clone_url: `https://${qualified}.git`
};

test('a native project read binds the same Git destination without probing a CLI', (t) => {
  const { box, env, stub, file, log } = fixture(t);
  stub('gh', '');
  const args = [...target, 'github', '--github', 'project'];
  file('project', JSON.stringify(nativeRepo));
  const result = resolve(box, env, resolver, args);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).qualified, qualified);
  for (const change of [
    { id: 2 },
    { full_name: 'other/kit' },
    { clone_url: 'https://other.test/octo/kit.git' },
    { html_url: `https://ghe.example.test/${repo}` }
  ]) {
    file('project', JSON.stringify({ ...nativeRepo, ...change }));
    assert.equal(
      resolve(box, env, resolver, [...args, '--expect', result.stdout]).status,
      16
    );
  }
  file('project', 'PRIVATE');
  assert.equal(resolve(box, env, resolver, args).status, 16);
  assert.deepEqual(log(), []);
});

test('native queue reads require complete catalogs, open issues and nested labels', (t) => {
  const { box, env, stub, file, log } = fixture(t);
  stub('gh', '');
  const list = (nodes: object[]) => ({
    nodes,
    totalCount: nodes.length,
    pageInfo: { hasNextPage: false }
  });
  const labels = list([{ name: 'ai: hold' }, { name: 'ai: approved' }]);
  const row = {
    number: 31,
    state: 'OPEN',
    title: 'Fix it',
    createdAt: '2026-01-01T00:00:00Z',
    labels
  };
  const issues = list([
    row,
    { ...row, number: 32, labels: list([{ name: 'bug' }]) }
  ]);
  const readQueue = (change: object, ...args: string[]) => {
    file(
      'snapshot',
      JSON.stringify({
        ...nativeRepo,
        hasIssuesEnabled: true,
        labels,
        issues,
        ...change
      })
    );
    return resolve(
      box,
      { ...env, PATH: env.PATH + ':' + process.env.PATH },
      join(ROOT, 'scripts/work-loop.sh'),
      ['--github', 'snapshot', ...(args.length ? args : ['select'])]
    );
  };
  const ok = readQueue({});
  assert.equal(ok.status, 0, ok.stderr);
  assert.deepEqual(
    JSON.parse(ok.stdout).held.map((item: { number: number }) => item.number),
    [31]
  );
  assert.deepEqual(JSON.parse(ok.stdout).queue, []);
  const candidates = readQueue({}, 'candidates', 'github');
  assert.equal(candidates.status, 0, candidates.stderr);
  assert.deepEqual(JSON.parse(candidates.stdout), [
    { number: 32, title: row.title, createdAt: row.createdAt, labels: ['bug'] }
  ]);
  assert.notEqual(
    readQueue({}, 'approved', 'github', '31', 'approved').status,
    0
  );
  for (const change of [
    { labels: { ...labels, totalCount: 3 } },
    { issues: { ...issues, pageInfo: { hasNextPage: true } } },
    { issues: list([{ ...row, labels: { ...labels, totalCount: 3 } }]) },
    { hasIssuesEnabled: false },
    { issues: list([row, row]) },
    { issues: list([{ ...row, state: 'CLOSED' }]) }
  ]) {
    const failed = readQueue(change);
    assert.notEqual(failed.status, 0);
    assert.equal(failed.stdout, '');
  }
  file('.tituskirch-skills.json', '{"work":{"triage":{"enabled":true}}}');
  commitPolicy(box.repo);
  const intake = { ...row, labels: list([{ name: 'needs triage' }]) };
  const triage = readQueue(
    {
      issues: list([
        intake,
        { ...row, number: 33, labels: list([{ name: 'ai: triaging' }]) }
      ])
    },
    'candidates',
    'github',
    'triage'
  );
  assert.equal(triage.status, 0, triage.stderr);
  assert.deepEqual(JSON.parse(triage.stdout), [
    {
      number: 31,
      title: row.title,
      createdAt: row.createdAt,
      labels: ['needs triage']
    }
  ]);
  assert.deepEqual(log(), []);
});

// Host calls are stand-ins. Exercise the shipped selection and recovery recipes,
// with both clients observing the same remote effects.
test('route each operation independently and reconcile before spending a retry', (t) => {
  const { box, env, file, stub, log } = fixture(t);
  const choose = tracker
    .split('# github-route:begin')[1]
    ?.split('# github-route:end')[0];
  assert.ok(choose);
  file('draft', body);
  for (const tool of ['native', 'gh'])
    stub(
      tool,
      `
case "$1" in
  create)
    if [ "${tool}" = native ] && [ "$absent" = yes ]; then exit 1; fi
    printf '%s\\n' '${JSON.stringify([issue])}' >>effects
    [ "${tool}" != native ] || exit 1 ;;
  pages|api)
    echo '[]'
    cat effects
    case "$mode" in partial) exit 1 ;; multiple) printf '%s\\n' '${JSON.stringify([{ ...issue, number: 32, html_url: issueUrl(32) }])}' ;; esac ;;
esac
exit 0`
    );
  file(
    'operation',
    `set -e
bound='{"login":"octo","id":7,"host":"${host}"}'
destination=$(sh "$resolver" --forge --remote origin --provider github --github project)
title='Fix it'
file=draft
revision=original
${choose}
readback() {
  route=$(choose <readback) || exit 1
  if [ "$route" = gh ]; then
    host='${host}'
    repository='${repo}'
    same_github() { test "$(choose <readback)" = gh; }
    ${recover}
  else
    pages=$(native pages) || exit 1
    ${matchPages}
  fi
}
attempt=first
route=$(choose <first)
"$route" create || :
result=$(readback)
if [ "$result" = absent ]; then
  route=$(choose retry <retry)
  attempt=second
  "$route" create
  result=$(readback)
fi
echo "$result"`
  );
  file('project', JSON.stringify(nativeRepo));
  const evidence = {
    actor: { login: 'octo', id: 7, host },
    repoId: 1,
    qualified,
    permission: true,
    revision: 'original'
  };
  const cli = { gh: evidence };
  for (const [mode, expected] of [
    ['required', ['native create', 'native pages']],
    ['partial-support', ['gh create', 'native pages']],
    ['cli', ['gh create', pages]],
    ['lost', ['native create', pages]],
    ['multiple', ['native create', pages]],
    ['partial', ['native create', pages]],
    ['absent', ['native create', pages, 'gh create', pages]],
    ['denied', []],
    ['actor', []],
    ['repo', []],
    ['preview', []],
    ['changed', ['native create', pages]],
    ['retry-denied', ['native create', pages]],
    ['other-account', ['native create', pages]],
    ['stale', ['native create', pages]],
    ['uncertain', ['native create', pages]]
  ] as const) {
    const absent = [
      'absent',
      'changed',
      'stale',
      'uncertain',
      'retry-denied',
      'other-account'
    ].includes(mode);
    const native = structuredClone(evidence);
    if (mode === 'denied') native.permission = false;
    if (mode === 'actor') native.actor.id = 8;
    if (mode === 'repo') native.repoId = 2;
    const required = mode === 'required';
    file('calls', '');
    file('effects', '');
    file(
      'first',
      JSON.stringify(
        required
          ? { native }
          : mode === 'cli'
            ? cli
            : {
                ...cli,
                native: mode === 'partial-support' ? undefined : native
              }
      )
    );
    file(
      'readback',
      JSON.stringify(required || mode === 'partial-support' ? { native } : cli)
    );
    file(
      'retry',
      JSON.stringify({
        gh: {
          ...evidence,
          actor: { ...evidence.actor, id: mode === 'other-account' ? 8 : 7 },
          permission: mode !== 'retry-denied',
          revision: mode === 'changed' ? 'new' : 'original'
        }
      })
    );
    const run = resolve(
      box,
      {
        ...env,
        resolver,
        mode,
        approved: mode === 'preview' ? 'no' : 'yes',
        absent: absent ? 'yes' : 'no',
        ...(absent && mode !== 'uncertain'
          ? { absence_for: mode === 'stale' ? 'previous' : 'first' }
          : {})
      },
      'operation'
    );
    assert.deepEqual(log(), expected, mode + ' ' + run.stderr);
    assert.equal(
      run.status === 0,
      ['required', 'cli', 'partial-support', 'lost', 'absent'].includes(mode),
      mode + ' ' + run.stderr
    );
    if (run.status === 0) assert.equal(run.stdout, '31\n');
    const effects = readFileSync(join(box.repo, 'effects'), 'utf8');
    assert.equal(
      effects,
      expected.length && (!absent || mode === 'absent')
        ? JSON.stringify([issue]) + '\n'
        : '',
      mode
    );
  }
});
