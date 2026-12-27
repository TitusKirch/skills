// Validate committed preferences separately from generated repository records.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Ajv2020, type AnySchema, type ErrorObject } from 'ajv/dist/2020.js';
import { repositoryPreferences, ROOT } from './helpers.ts';

const schema = JSON.parse(
  readFileSync(join(ROOT, 'tituskirch-skills.schema.json'), 'utf8')
) as AnySchema;
const ajv = new Ajv2020({ strict: false, allErrors: true });
const validate = ajv.compile(schema);

const why = () =>
  (validate.errors ?? [])
    .map((e: ErrorObject) => `${e.instancePath} ${e.message}`)
    .join(' | ');

const accepts = (config: unknown, note: string) =>
  assert.ok(validate(config), `${note} — rejected: ${why()}`);
const rejects = (config: unknown, note: string) =>
  assert.equal(
    validate(config),
    false,
    `${note} — was accepted but should not be`
  );

const validateRecords = ajv.compile(
  JSON.parse(
    readFileSync(join(ROOT, 'tituskirch-skills.records.schema.json'), 'utf8')
  ) as AnySchema
);

test('repository records accept both owners and refuse preferences', () => {
  const both = {
    featuresOffered: '0.31.0',
    syncTemplate: {
      tag: 'v0.5.0',
      deviations: [
        {
          item: 'renovate.json',
          verdict: 'keep',
          reason: 'we use Dependabot',
          revision: 'v0.6.0'
        }
      ]
    }
  };
  assert.ok(validateRecords(both));
  assert.ok(validateRecords({}));
  assert.equal(validateRecords({ ...both, work: false }), false);
  assert.equal(validateRecords({ featuresOffered: null }), false);
  assert.equal(validateRecords({ syncTemplate: { deviations: [] } }), false);
  assert.ok(
    validateRecords({ ...both, declinedProductSkills: ['gitignore-sync'] })
  );
  assert.equal(
    validateRecords({ declinedProductSkills: ['duxt', 'duxt'] }),
    false
  );
  assert.equal(validateRecords({ declinedProductSkills: ['duxt\n'] }), false);
  rejects(
    { featuresOffered: both.featuresOffered },
    'offer history is a record'
  );
  rejects({ syncTemplate: both.syncTemplate }, 'template history is a record');
  rejects(
    { declinedProductSkills: ['gitignore-sync'] },
    'refusals are records'
  );
});

describe('configs that actually exist', () => {
  test("this repo's preferences validate", () => {
    accepts(repositoryPreferences(), '.tituskirch-skills.json');
  });

  test('only an absent preferences file falls back to the defaults', () => {
    const dir = mkdtempSync(join(tmpdir(), 'repo-preferences-'));
    const file = join(dir, '.tituskirch-skills.json');
    try {
      assert.deepEqual(repositoryPreferences(dir), {});
      const preferences = { release: { base: 'stable' } };
      writeFileSync(file, JSON.stringify(preferences));
      assert.deepEqual(repositoryPreferences(dir), preferences);
      writeFileSync(file, '{');
      assert.throws(() => repositoryPreferences(dir), SyntaxError);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('project fixtures validate and the legacy profile fixture fails', () => {
    const dir = join(ROOT, 'test', 'fixtures');
    const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
    assert.ok(files.length > 0, 'there should be fixtures to check');
    for (const file of files) {
      const config: unknown = JSON.parse(readFileSync(join(dir, file), 'utf8'));
      if (file === 'with-profiles.json') rejects(config, file);
      else accepts(config, file);
    }
  });
});

describe('one optional repository file', () => {
  test('accepts defaults, partial decisions and section opt-outs', () => {
    accepts({}, 'no preferences');
    accepts(
      { issue: { language: 'de' }, pr: { base: 'dev' } },
      'German issues'
    );
    accepts(
      {
        language: 'en',
        issue: {
          language: { title: 'de', body: 'de' },
          template: null,
          labels: { exclude: ['stack:*'] },
          title: { convention: 'plain' }
        },
        commit: { language: 'en', scopes: false, scopeVocab: ['docs'] },
        pr: { language: 'en', title: { convention: 'conventional' } },
        work: { branch: 'worktree' },
        pruneBranches: { protect: ['release/*'] }
      },
      'section conventions and additional branch protection'
    );
    for (const section of [
      'commit',
      'pr',
      'release',
      'mergeDeps',
      'issue',
      'work',
      'docs',
      'pruneBranches',
      'maintainRepo',
      'superviseRepo',
      'triageInbox'
    ])
      accepts({ [section]: false }, section);
    rejects({ nope: 1 }, 'unknown root key');
    rejects({ work: { nope: 1 } }, 'unknown section key');
    rejects({ work: { branch: 'pr:dev' } }, 'unknown branch mode');
    rejects({ release: { promote: 'nope' } }, 'unknown promotion mode');
    rejects({ pruneBranches: { protect: [''] } }, 'empty protection pattern');
  });

  test('personal settings and delegation policy cannot enter the project', () => {
    const pair = ['claude:opus@high', 'codex:gpt-6.3-astra@high'];
    for (const setting of [
      { preset: 'default' },
      { defaultProfile: 'fast' },
      { profiles: {} },
      { profiles: { ci: { language: 'en' } } },
      { attended: true },
      { attended: false },
      { unattended: true },
      { launcher: 'hc' },
      { launcher: 'builtin' },
      { agents: { roles: { routine: { run: pair[0] } } } },
      { agents: { 'implement-issue': { run: pair[0], hard: pair[1] } } },
      { agents: { 'refine-issue': { consensus: pair, rounds: [2, 2] } } },
      { agents: { 'design-brand': { consensus: pair } } },
      { agents: { 'update-deps': { escalate: pair } } },
      { agents: { 'write-docs': false } },
      { providers: ['codex'] },
      { restrictions: ['codex'] },
      { pruneBranches: { age: 30 } }
    ])
      rejects(setting, JSON.stringify(setting));
  });

  test('retired work tuning and bounds fail even with valid values', () => {
    for (const setting of [
      { parallel: true },
      { parallel: false },
      { concurrency: 2 },
      { admission: 'adaptive' },
      { loop: { mode: 'auto' } },
      { loop: { wait: 60 } },
      { loop: { maxWait: 600 } },
      { lock: { staleAfter: 3600 } },
      { review: { timeout: 2400 } },
      { review: { hardCap: 5 } },
      { review: { maxRounds: 3 } },
      { priorityLabels: ['urgent', 'high', 'medium', 'low'] }
    ])
      rejects({ work: { cap: 10, ...setting } }, JSON.stringify(setting));
  });

  test('task and stage limits are independent positive integers', () => {
    accepts(
      {
        taskAllowance: 20,
        work: { cap: 12 },
        triageInbox: { cap: 3 },
        mergeDeps: { cap: 5 }
      },
      'all ceilings together'
    );
    accepts(
      { taskAllowance: 1, work: false, triageInbox: false, mergeDeps: false },
      'disabled stages'
    );
    for (const key of ['taskAllowance', 'work', 'triageInbox', 'mergeDeps']) {
      const config = (cap: unknown) =>
        key === 'taskAllowance' ? { taskAllowance: cap } : { [key]: { cap } };
      accepts(config(1), key);
      for (const cap of [0, -1, 1.5, '2', false, null])
        rejects(config(cap), key + ' ' + String(cap));
    }
  });
});

test('late CI can opt in to one identified GitHub label mirror', () => {
  const config = (githubLabelMirror: unknown) => ({
    work: { review: { githubLabelMirror } }
  });
  accepts(
    config({ id: 12345, login: 'label-mirror[bot]' }),
    'one immutable GitHub account and its expected login'
  );
  accepts(config(false), 'mirror explicitly disabled');
  rejects(config(true), 'blanket mirror exemption');
  rejects(config({ login: 'label-mirror[bot]' }), 'missing account ID');
  rejects(config({ id: 12345 }), 'missing expected login');
  rejects(config({ id: 12345, login: ' ' }), 'blank login');
  rejects(config({ id: '12345', login: 'label-mirror[bot]' }), 'string ID');
  rejects(config({ id: 0, login: 'label-mirror[bot]' }), 'nonpositive ID');
});

describe('the trustedBots allowlist', () => {
  test('accepts an empty list and entries carrying an id and a login', () => {
    accepts({ trustedBots: [] }, 'empty allowlist');
    accepts(
      { trustedBots: [{ id: 49699333, login: 'dependabot[bot]' }] },
      'integer id (GitHub user.id)'
    );
    accepts(
      { trustedBots: [{ id: 'app_123', login: 'kirchdev-release[bot]' }] },
      'string id'
    );
  });

  test('an entry must carry both the id and the login, and nothing else', () => {
    rejects({ trustedBots: [{ id: 1 }] }, 'login missing');
    rejects({ trustedBots: [{ login: 'x' }] }, 'id missing');
    rejects(
      { trustedBots: [{ id: 1, login: 'x', note: 'extra' }] },
      'unknown key in an entry'
    );
    rejects({ trustedBots: [{ id: 1, login: '' }] }, 'empty login');
    rejects({ trustedBots: {} }, 'not an array');
  });
});

describe('canonical lifecycle labels and markers', () => {
  for (const key of [
    'approved',
    'implementing',
    'awaitingReview',
    'reviewing',
    'changesRequested',
    'escalated',
    'accepted',
    'blocked',
    'needsTriage',
    'refining',
    'awaitingApproval',
    'hold'
  ]) {
    test(key + ' can only opt out', () => {
      const config = (value: unknown) => ({
        work: { labels: { [key]: value } }
      });
      accepts(config(false), 'disabled');
      for (const value of ['ai: custom', '', 1, true, null])
        rejects(config(value), String(value));
    });
  }

  test('omission selects conventions and repo alone takes a label', () => {
    accepts({ work: { labels: {} } }, 'no opt-outs');
    accepts(
      { work: { labels: { repo: 'repo: project', hold: false } } },
      'scope'
    );
    accepts({ work: { labels: { repo: false } } }, 'no repo filter');
    rejects(
      { work: { labels: { approved: 'ai: approved' } } },
      'even canonical spellings retire'
    );
    for (const repo of ['', ' ', true, 1, null])
      rejects({ work: { labels: { repo } } }, 'invalid scope');
    for (const key of [
      'ready',
      'working',
      'reviewRequested',
      'needsHuman',
      'done'
    ])
      rejects({ work: { labels: { [key]: false } } }, key);
  });
});

describe('recording feature decisions', () => {
  test('CI substitution takes an explicit decline or a workflow and complete job list', () => {
    const verifyCi = { workflow: 'verify.yml', jobs: ['Verify'] };
    accepts({ verifyCi: false }, 'the recorded decline');
    accepts({ verifyCi }, 'the opted-in policy');
    rejects({ verifyCi: true }, 'a bare switch does not declare equivalence');
    rejects(
      { verifyCi: { ...verifyCi, workflow: '../verify.yml' } },
      'a workflow filename only'
    );
    rejects({ verifyCi: { ...verifyCi, jobs: [] } }, 'a nonempty job list');
    rejects(
      { verifyCi: { ...verifyCi, jobs: ['Verify', 'Verify'] } },
      'unique job names'
    );
  });
});

describe('the accepted/done split in the Linear state map', () => {
  const linearWork = (states: Record<string, string>) => ({
    work: {
      tracker: 'linear',
      linear: { team: 'ENG', statuses: ['Todo', 'Accepted'], states },
      labels: { repo: 'repo: x' }
    }
  });

  test('accepts either key alone, and both together', () => {
    accepts(linearWork({ accepted: 'Accepted' }), 'accepted alone');
    accepts(linearWork({ done: 'Done' }), 'done alone — the unmigrated config');
    accepts(
      linearWork({ accepted: 'Ready for release', done: 'Done' }),
      'both, which is the shape the split is for'
    );
    accepts(linearWork({}), 'neither — the lifecycle runs on labels alone');
  });

  test('accepted is a non-empty string like every other state name', () => {
    rejects(linearWork({ accepted: '' }), 'empty accepted state');
    rejects(
      { work: { linear: { states: { accepted: 1 } } } },
      'numeric accepted state'
    );
    rejects(
      { work: { linear: { states: { accepted: false } } } },
      'accepted is a state name, not a labelOrOff'
    );
  });

  test('the old key is not silently re-spelled', () => {
    rejects(
      { work: { linear: { states: { shipped: 'Done' } } } },
      'shipped was the rejected alternative and is not a key'
    );
  });
});

describe('the local file tracker', () => {
  test('a bare {tracker:local} is valid at the root, unlike linear', () => {
    accepts({ issue: { tracker: 'local' } }, 'root issue, no companion key');
    accepts({ work: { tracker: 'local' } }, 'root work, no companion key');
  });

  test('the directory is an optional non-empty string on both sections', () => {
    accepts(
      { issue: { tracker: 'local', local: { dir: 'docs/issues' } } },
      'issue.local.dir'
    );
    accepts(
      { work: { tracker: 'local', local: { dir: '.agents/issues' } } },
      'work.local.dir'
    );
    accepts({ work: { tracker: 'local', local: {} } }, 'dir left to default');
    rejects({ work: { local: { dir: '' } } }, 'empty dir');
    rejects({ issue: { local: { dir: 1 } } }, 'numeric dir');
    rejects({ work: { local: { path: '.agents/issues' } } }, 'unknown key');
  });

  test('the linear constraints are not extended to it', () => {
    accepts(
      {
        issue: { tracker: 'local', local: { dir: 'docs/issues' } },
        work: { labels: { approved: false } }
      },
      'no linear/labels.repo/statuses demanded of a local tracker'
    );
  });

  test('an unknown tracker is still rejected', () => {
    rejects({ work: { tracker: 'files' } }, 'files is not the name');
    rejects({ issue: { tracker: 'gitea' } }, 'no forge doubles as a tracker');
  });
});

// work.feedback routes the loops' round-by-round output to the PR or the issue. Its
// default is derived from work.branch rather than written into the schema, so the
// key has to stay omittable — a config that never sets it is the normal one.
describe('the feedback destination', () => {
  test('accepts either mode', () => {
    accepts({ work: { feedback: 'pr' } }, 'feedback on the pull request');
    accepts(
      { work: { feedback: 'issue' } },
      "feedback in the issue's comments"
    );
  });

  test('omitting it stays valid — the default comes from work.branch', () => {
    accepts({ work: { branch: 'branch:dev' } }, 'no feedback key');
  });

  test('rejects anything that is not one of the two modes', () => {
    rejects(
      { work: { feedback: 'both' } },
      'both was the rejected alternative'
    );
    rejects({ work: { feedback: '' } }, 'empty destination');
    rejects({ work: { feedback: false } }, 'feedback is not a labelOrOff');
  });
});

// work.review.blockOn only ever ADDS to the three blockers every review applies: a red
// gate, an unmet approved requirement and a severe reachable defect are a floor, not a
// default a repo could replace. So the key takes the two optional kinds and nothing else —
// naming a floor kind would read as if leaving it out switched it off.
describe('the review blocking policy', () => {
  test('accepts the optional kinds alone, together or empty', () => {
    accepts({ work: { review: { blockOn: [] } } }, 'no added kind');
    accepts(
      { work: { review: { blockOn: ['hardening'] } } },
      'hardening blocks'
    );
    accepts({ work: { review: { blockOn: ['style'] } } }, 'style blocks');
    accepts(
      { work: { review: { blockOn: ['hardening', 'style'] } } },
      "today's strict behaviour"
    );
    accepts(
      {
        work: { review: { githubLabelMirror: false, hints: {}, blockOn: [] } }
      },
      'beside the other review keys'
    );
  });

  test('rejects a floor kind, an unknown kind, a duplicate or a bare string', () => {
    for (const floor of ['gate', 'requirement', 'severe'])
      rejects(
        { work: { review: { blockOn: [floor] } } },
        `${floor} is a floor, not an option`
      );
    rejects(
      { work: { review: { blockOn: ['nits'] } } },
      'an unknown finding kind'
    );
    rejects(
      { work: { review: { blockOn: ['style', 'style'] } } },
      'a duplicate kind'
    );
    rejects(
      { work: { review: { blockOn: 'hardening' } } },
      'a bare string instead of a list'
    );
  });
});

// work.review.hints routes what no longer blocks. Its defaults write nothing to the
// tracker, so every value that does — a follow-up issue per hint, a collection issue —
// is something a repo spells out, per hint kind. The kinds are blockOn's two optional
// ones: the floor kinds always block, so they never reach the routing.
describe('the review hint routing', () => {
  test('accepts each setting alone and all together', () => {
    accepts({ work: { review: { hints: {} } } }, 'every default');
    for (const duringRound of ['optional', 'required', 'ignore'])
      accepts(
        { work: { review: { hints: { duringRound } } } },
        `duringRound ${duringRound}`
      );
    for (const onDone of ['list', 'drop'])
      accepts({ work: { review: { hints: { onDone } } } }, `onDone ${onDone}`);
    for (const route of ['issue', 'collect', 'list', false])
      accepts(
        { work: { review: { hints: { followUp: { hardening: route } } } } },
        `followUp ${String(route)}`
      );
    accepts(
      { work: { review: { hints: { followUp: { style: { collect: 42 } } } } } },
      'a collection issue by number'
    );
    accepts(
      {
        work: {
          review: { hints: { followUp: { style: { collect: 'ENG-123' } } } }
        }
      },
      'a collection issue by key'
    );
    accepts(
      {
        work: {
          review: {
            blockOn: [],
            hints: {
              duringRound: 'optional',
              onDone: 'list',
              followUp: { hardening: 'issue', style: { collect: 7 } }
            }
          }
        }
      },
      'beside blockOn, every key set'
    );
    accepts(
      {
        work: {
          review: {
            hints: {
              duringRound: 'ignore',
              onDone: 'drop',
              followUp: { hardening: 'issue' }
            }
          }
        }
      },
      'legacy modes alongside an independent route'
    );
  });

  test('rejects an unknown setting, value or kind, and a malformed collection', () => {
    rejects(
      { work: { review: { hints: { nitPass: true } } } },
      'there is no nit pass'
    );
    rejects(
      { work: { review: { hints: { duringRound: 'blocking' } } } },
      'a hint never blocks'
    );
    rejects(
      { work: { review: { hints: { onDone: 'nitPass' } } } },
      'onDone lists or drops'
    );
    rejects(
      { work: { review: { hints: { followUp: { nits: 'list' } } } } },
      'nits is not a finding kind'
    );
    for (const floor of ['gate', 'requirement', 'severe'])
      rejects(
        { work: { review: { hints: { followUp: { [floor]: 'list' } } } } },
        `${floor} always blocks, so it is never routed as a hint`
      );
    rejects(
      { work: { review: { hints: { followUp: { style: true } } } } },
      'true says nothing about where'
    );
    rejects(
      { work: { review: { hints: { followUp: { style: 'pr' } } } } },
      'an unknown destination'
    );
    rejects(
      { work: { review: { hints: { followUp: { style: { collect: 0 } } } } } },
      'issue numbers start at 1'
    );
    rejects(
      { work: { review: { hints: { followUp: { style: { collect: '' } } } } } },
      'an empty key'
    );
    rejects(
      { work: { review: { hints: { followUp: { style: {} } } } } },
      'a collection without its issue'
    );
    rejects(
      {
        work: {
          review: { hints: { followUp: { style: { collect: 7, label: 'x' } } } }
        }
      },
      'a collection with an unknown key'
    );
  });
});

describe('legacy destination settings', () => {
  for (const setting of [
    { forge: 'github' },
    { forgeHost: null },
    { forgeHost: 'git.example.test:8443' }
  ]) {
    test(`rejects ${Object.keys(setting)[0]} at the root and in a profile`, () => {
      rejects(setting, 'removed root setting');
      rejects(
        { profiles: { ci: { language: 'en', ...setting } } },
        'removed profile setting'
      );
    });
  }
});

// merge-deps selects its queue by authorship, and on GitHub that author is a constant
// (app/dependabot). On GitLab it is not: Renovate is always self-run there, so its
// account is a per-repo, per-instance fact and has to be configured. The schema's job
// is to make sure the key can only ever *narrow* — exactly one identity, matched on an
// immutable id — because a key that could widen would dissolve the skill's one hard
// guarantee. Every rejection below is a way of widening it.
describe("merge-deps' GitLab bot identity", () => {
  test('it is one identity, carrying both the id that matches and the login that reads', () => {
    accepts(
      { mergeDeps: { gitlab: { bot: { id: 4207, login: 'renovate-bot' } } } },
      'the numeric id GitLab mints for a user'
    );
    accepts(
      {
        mergeDeps: {
          gitlab: { bot: { id: 12, login: 'project_4_bot_a1b2c3' } }
        }
      },
      'the internal bot user behind a project access token'
    );
    accepts(
      {
        mergeDeps: { merge: 'grouped', gitlab: { bot: { id: 7, login: 'r' } } }
      },
      'it sits beside the existing keys, not instead of them'
    );
  });

  test('it is omittable — absent means the skill stops, not that it guesses', () => {
    accepts(
      { mergeDeps: { merge: 'patch' } },
      'a GitHub repo names no identity'
    );
  });

  test('half an identity is not an identity', () => {
    rejects(
      { mergeDeps: { gitlab: { bot: { login: 'renovate-bot' } } } },
      'a login alone — the login is for reading, never for matching'
    );
    rejects(
      { mergeDeps: { gitlab: { bot: { id: 4207 } } } },
      'an id alone — unreadable, so a rename would never be spotted'
    );
    rejects(
      { mergeDeps: { gitlab: { bot: { id: 4207, login: '' } } } },
      'an empty login'
    );
    rejects({ mergeDeps: { gitlab: { bot: {} } } }, 'an empty identity');
  });

  // The id is the half that actually matches, so an unusable one is worse than a
  // missing one: it fails closed (nothing equals it, nothing is touched) and so
  // reads on the run as a healthy empty queue rather than as a broken config.
  test('an id has to be one an account could actually have', () => {
    rejects(
      { mergeDeps: { gitlab: { bot: { id: '', login: 'renovate-bot' } } } },
      'an empty id — half an identity wearing both keys'
    );
    rejects(
      { mergeDeps: { gitlab: { bot: { id: 0, login: 'renovate-bot' } } } },
      'a zero id — GitLab mints user ids from 1, so this is no account'
    );
    rejects(
      { mergeDeps: { gitlab: { bot: { id: -4207, login: 'renovate-bot' } } } },
      'a negative id'
    );
    accepts(
      { mergeDeps: { gitlab: { bot: { id: '4207', login: 'renovate-bot' } } } },
      'the id as a string — the shape trustedBots already allows'
    );
  });

  test('it names an identity, never a way of finding one', () => {
    rejects(
      { mergeDeps: { gitlab: { bot: 'renovate-bot' } } },
      'a bare login — nothing immutable to match on'
    );
    rejects(
      { mergeDeps: { gitlab: { bot: [{ id: 1, login: 'a' }] } } },
      'a list — the key names exactly one author, never a set'
    );
    rejects(
      {
        mergeDeps: {
          gitlab: {
            bot: { id: 1, login: 'a', selector: 'label:dependencies' }
          }
        }
      },
      'a selector — the one thing that would let a repo widen what must not widen'
    );
    rejects(
      { mergeDeps: { gitlab: { botBranchPrefix: 'renovate/' } } },
      'a branch prefix — settable by anyone, so never a selection input'
    );
  });
});

describe('the GitLab issue tracker', () => {
  test('a bare {tracker:gitlab} is valid at the root, like github', () => {
    accepts({ issue: { tracker: 'gitlab' } }, 'root issue, no companion key');
    accepts({ work: { tracker: 'gitlab' } }, 'root work, no companion key');
  });

  test('the linear constraints are not extended to it', () => {
    accepts(
      { work: { tracker: 'gitlab', labels: { hold: false } } },
      'no linear/labels.repo/statuses demanded of a gitlab tracker'
    );
  });
});

describe('fixed optional integrations', () => {
  for (const [scope, control, legacy, provider] of [
    ['root', 'grilling', 'grillWith', 'grilling'],
    ['work', 'diagnosingBugs', 'diagnoseWith', 'diagnosing-bugs'],
    [
      'work',
      'resolveConflicts',
      'resolveConflictsWith',
      'resolving-merge-conflicts'
    ]
  ] as const) {
    const setting = (key: string, value: unknown) =>
      scope === 'root' ? { [key]: value } : { work: { [key]: value } };
    test(
      control + ' accepts booleans and rejects the legacy provider selector',
      () => {
        accepts(setting(control, false), 'explicit disable');
        accepts(setting(control, true), 'explicit enable');
        rejects(setting(control, provider), 'a control cannot name a provider');
        rejects(setting(control, null), 'null is legacy only');
        for (const value of [provider, false, null, 'custom-provider'])
          rejects(setting(legacy, value), legacy);
      }
    );
  }

  test('diagnosis and conflict controls belong under work', () => {
    rejects({ diagnosingBugs: true }, 'root diagnosis');
    rejects({ resolveConflicts: false }, 'root conflict resolution');
    rejects({ work: { grilling: false } }, 'grilling belongs at the root');
  });
});

test('new config rejects the retired docs preset in the base and profiles', () => {
  rejects({ docs: { preset: 'package' } }, 'retired base key');
  rejects(
    { profiles: { ci: { docs: { preset: 'cli' } } } },
    'retired profile key'
  );
});

test('new config rejects every retired docs render value in the base and profiles', () => {
  for (const render of ['duxt', null]) {
    rejects({ docs: { render } }, 'retired base key');
    rejects(
      { profiles: { inactive: { docs: { render } } } },
      'retired profile key'
    );
  }
  accepts({ docs: false }, 'docs opt-out');
});

describe('the hosted docs URL', () => {
  test('accepts a published docs URL with a project path', () => {
    accepts(
      { docs: { url: 'https://docs.example.com/projects/cli/' } },
      'the docs site may be hosted under a path'
    );
  });

  test('accepts a docs URL at the site root', () => {
    accepts({ docs: { url: 'https://docs.example.com/' } }, 'hosted docs');
  });

  test('requires a web URL when docs.url is present', () => {
    for (const url of ['', '/docs', 'https://', 'file:///docs', true]) {
      rejects({ docs: { url } }, `invalid hosted docs URL ${url}`);
    }
  });
});

describe('manifest chat links', () => {
  test('accepts a chat URL', () => {
    const links = { chat: 'https://discord.gg/example' };
    accepts({ links }, 'a project chat URL');
  });

  test('rejects invalid URLs and unrelated link settings', () => {
    for (const chat of ['', '/chat', 'file:///chat', true]) {
      rejects({ links: { chat } }, `invalid chat URL ${chat}`);
    }
    rejects({ links: { funding: 'https://example.com' } }, 'unknown link');
  });
});

// docs.locales names the *additional* locale trees. docs.language stays the
// default locale — the tree at the source root with no folder of its own — so
// the two keys answer different questions and a repo sets both. Listing a
// locale is the whole switch: it binds write-docs to maintain and translate
// that tree, and an absent key leaves single-locale behaviour untouched.
describe('docs.locales — the additional locale trees', () => {
  test('a listed locale is an additional tree beside the default one', () => {
    accepts({ docs: { locales: ['de-DE'] } }, 'one additional locale');
    accepts(
      { docs: { language: 'en-GB', locales: ['de-DE', 'pt-BR'] } },
      'a default locale plus two more'
    );
    accepts(
      { docs: { url: 'https://docs.example.com/', locales: ['de-DE'] } },
      'alongside the other docs keys'
    );
  });

  test('absent is single-locale, and stays valid', () => {
    accepts({ docs: {} }, 'no locales key at all');
    accepts({ docs: { language: 'en' } }, 'a default locale and nothing else');
  });

  test('a tag may be region-qualified, script-qualified, or a bare language', () => {
    accepts({ docs: { locales: ['pt-BR'] } }, 'language + region');
    accepts(
      { docs: { locales: ['zh-Hans-CN'] } },
      'language + script + region'
    );
    accepts({ docs: { locales: ['es-419'] } }, 'a numeric UN M.49 region');
    accepts({ docs: { locales: ['de'] } }, 'a bare language subtag');
  });

  test('an empty list is rejected — absent is how a repo says no', () => {
    rejects({ docs: { locales: [] } }, 'an empty list states nothing');
  });

  test('a locale is named once', () => {
    rejects({ docs: { locales: ['de-DE', 'de-DE'] } }, 'a duplicated locale');
  });

  test('rejects what cannot name a locale tree', () => {
    rejects({ docs: { locales: 'de-DE' } }, 'a scalar, not a list');
    rejects({ docs: { locales: [''] } }, 'an empty tag');
    rejects(
      { docs: { locales: ['de_DE'] } },
      'an underscore is not a separator'
    );
    rejects({ docs: { locales: ['German'] } }, 'a language name, not a tag');
    rejects({ docs: { locales: [null] } }, 'a null entry');
  });

  // duxt can source a locale from an entirely different repository
  // ({ locale: 'de-DE', repo: 'acme/docs-de' }). That is the consuming site's
  // config, not this one: write-docs only ever writes inside this repo's docs/,
  // so the object form has no meaning here and must not be silently accepted.
  test("the repo-hosted form is duxt's config, not this key's", () => {
    rejects(
      { docs: { locales: [{ locale: 'de-DE', repo: 'acme/docs-de' }] } },
      'a locale sourced from another repository'
    );
  });
});

describe('Linear tracker inheritance and overrides', () => {
  const issue = { tracker: 'linear', linear: { team: 'ENG' } };
  const queue = { linear: { statuses: ['Todo'] }, labels: { repo: 'demo' } };
  const work = { tracker: 'linear', ...queue };

  test('the team is its own or the one of issue', () => {
    accepts({ issue, work }, 'inherited');
    accepts(
      { work: { ...work, linear: { team: 'ENG', ...queue.linear } } },
      'its own'
    );
    rejects({ work }, 'no issue section');
    rejects({ issue: false, work }, 'issue switched off');
    rejects({ issue: { tracker: 'github' }, work }, 'no team in either');
    rejects(
      { issue: { ...issue, linear: { team: ' ' } }, work: false },
      'blank intake team'
    );
    rejects(
      { issue, work: { ...queue, linear: { ...queue.linear, team: ' ' } } },
      'blank team overrides fallback'
    );
  });

  test('an enabled Linear queue always needs statuses and an explicit repo decision', () => {
    rejects({ issue }, 'omitted work inherits Linear');
    for (const tracker of [{}, { tracker: 'linear' }]) {
      accepts({ issue, work: { ...queue, ...tracker } }, 'complete queue');
      accepts(
        { issue, work: { ...queue, ...tracker, labels: { repo: false } } },
        'single-repo team'
      );
      rejects({ issue, work: tracker }, 'missing scope and statuses');
      rejects(
        { issue, work: { ...tracker, labels: queue.labels } },
        'missing linear'
      );
      rejects(
        { issue, work: { ...tracker, linear: queue.linear } },
        'missing labels'
      );
      rejects(
        { issue, work: { ...tracker, ...queue, labels: {} } },
        'missing repo'
      );
      rejects(
        { issue, work: { ...tracker, ...queue, linear: {} } },
        'missing statuses'
      );
      for (const statuses of [[], [''], [' '], ['Todo', 'Todo'], 'Todo'])
        rejects(
          { issue, work: { ...tracker, ...queue, linear: { statuses } } },
          'invalid statuses'
        );
    }
  });

  test('an explicit exception or opt-out controls the queue only', () => {
    accepts({ issue, work: false }, 'Linear intake only');
    for (const tracker of ['local', 'gitlab', 'github'])
      accepts({ issue, work: { tracker } }, tracker + ' overrides Linear');
    rejects(
      { issue: { tracker: 'linear' }, work: false },
      'intake still needs its own team'
    );
    rejects(
      {
        issue: { tracker: 'linear' },
        work: { ...work, linear: { ...queue.linear, team: 'ENG' } }
      },
      'work cannot supply intake team'
    );
    accepts(
      {
        issue: { tracker: 'local' },
        work: { ...work, linear: { ...queue.linear, team: 'ENG' } }
      },
      'independent Linear queue'
    );
    accepts(
      { issue: { tracker: 'github', linear: issue.linear }, work },
      'team fallback across trackers'
    );
  });

  test('native priority and workflow mappings survive inheritance', () => {
    accepts(
      {
        issue: {
          tracker: 'linear',
          linear: {
            workspace: 'studio',
            team: 'ENG',
            project: 'Service',
            priority: 'urgent',
            defaultState: 'Inbox'
          }
        },
        work: {
          labels: { repo: 'repo: service', approved: false },
          linear: {
            statuses: ['Todo', 'Changes', 'Accepted'],
            states: {
              ready: 'Todo',
              working: 'Active',
              reviewRequested: 'Review',
              changesRequested: 'Changes',
              needsHuman: 'Help',
              accepted: 'Accepted',
              done: 'Shipped'
            }
          }
        }
      },
      'Linear state keys are independent of retired label aliases'
    );
  });

  test('sync and PR bindings cannot be declared by a preference', () => {
    for (const binding of [
      { sync: true },
      { syncMode: 'synced' },
      { githubIssue: 42 }
    ]) {
      rejects(
        { issue, work: { ...queue, linear: { ...queue.linear, ...binding } } },
        'queue binding'
      );
      rejects(
        {
          issue: { ...issue, linear: { ...issue.linear, ...binding } },
          work: queue
        },
        'intake binding'
      );
    }
  });
});

// A Linear connection reaches exactly one workspace, so a repo in a second one
// names it. The key is optional — one workspace stays a valid, unchanged config —
// but it is a URL key or id, never a URL.
describe('the Linear workspace key', () => {
  const linearIssue = (linear: Record<string, unknown>) => ({
    issue: { tracker: 'linear', linear: { team: 'ENG', ...linear } },
    work: false
  });

  test('is optional and takes a URL key or a workspace id', () => {
    accepts(linearIssue({}), 'no workspace — the single-workspace config');
    accepts(linearIssue({ workspace: 'kirchdev' }), 'URL key');
    accepts(
      linearIssue({ workspace: '4516d9ad-68d0-4581-ac58-94983c76bb7c' }),
      'workspace id'
    );
    accepts(
      { work: { linear: { workspace: 'kirchdev' } } },
      'work.linear takes it too'
    );
  });

  test('is never a URL or empty', () => {
    rejects(
      linearIssue({ workspace: 'https://linear.app/kirchdev' }),
      'a URL instead of its key'
    );
    rejects(linearIssue({ workspace: '' }), 'empty workspace');
    rejects(
      { work: { linear: { workspace: 'linear.app/kirchdev' } } },
      'a path in work.linear'
    );
  });
});

describe('mergeDeps.zeroMinorIsMajor — how a 0.x minor is tiered', () => {
  test('a boolean, off by default', () => {
    accepts({ mergeDeps: { merge: 'grouped', zeroMinorIsMajor: true } }, 'on');
    accepts({ mergeDeps: { zeroMinorIsMajor: false } }, 'off, said out loud');
    accepts({ mergeDeps: { merge: 'grouped' } }, 'absent is off');
  });

  test('anything but a boolean is refused', () => {
    rejects(
      { mergeDeps: { zeroMinorIsMajor: 'major' } },
      'a tier name is not the switch'
    );
  });
});

test('the deprecated dependency check still validates beside the project gate', () => {
  accepts(
    {
      verify: 'pnpm verify',
      mergeDeps: { verify: 'pnpm audit' }
    },
    'legacy dependency check'
  );
});

test('verification may be detected, but a declared command must have content', () => {
  accepts({ verify: null }, 'detect');
  for (const verify of ['', '  ', false, 1]) {
    rejects({ verify }, 'root command');
    rejects({ mergeDeps: { verify } }, 'additional dependency command');
    rejects(
      { verifyTiers: [{ name: 'docs', paths: ['docs/**'], verify }] },
      'tier command'
    );
  }
});

describe('maintenance is opt-in with fixed intervals', () => {
  const config = (schedule: unknown) => ({ maintainRepo: { schedule } });

  test('global and per-step decisions are booleans', () => {
    accepts({ maintainRepo: {} }, 'no schedule');
    accepts(config(true), 'all applicable steps');
    accepts(config(false), 'declined');
    accepts(config({}), 'no steps');
    accepts(
      config({
        'triage-security': true,
        'merge-deps': false,
        'update-deps': true,
        'update-tituskirch-skills': true,
        'sync-manifest-links': false,
        'write-agent-instructions': true,
        'write-contributing': true,
        'compact-readme': true,
        'write-docs': false
      }),
      'explicit decisions'
    );
  });

  test('even standard intervals cannot be pinned in preferences', () => {
    for (const schedule of [
      [],
      null,
      'true',
      { 'prune-branches': true },
      { 'configure-tituskirch-skills': false },
      { 'write-docs': { days: 30 } }
    ])
      rejects(config(schedule), JSON.stringify(schedule));
    for (const value of [
      7,
      'true',
      null,
      {},
      { days: 0 },
      { days: 1.5 },
      { days: 7 },
      { days: 7, paths: ['x'] }
    ])
      rejects(config({ 'update-deps': value }), JSON.stringify(value));
  });
});

// verifyTiers lets a repo declare narrower gates beside the root verify key, so the
// review can size its own run to what a pull request touched. The repo declares
// them and the review infers none: each tier is a name, the path patterns it covers
// and the command it runs. Absent or null means no tiers, the full gate every time,
// which is what every config written before the key existed means — so an empty
// list, a tier without patterns or a tier without a command has to be refused rather
// than read as "covers nothing" or "runs nothing".
describe('verify tiers — narrower gates the review may size to', () => {
  const prose = {
    name: 'prose',
    paths: ['skills/**/*.md', 'docs/**'],
    verify: 'pnpm check'
  };

  test('an ordered list of tiers sits beside the root verify key', () => {
    accepts(
      { verify: 'pnpm verify', verifyTiers: [prose] },
      'one tier beside the full gate'
    );
    accepts(
      {
        verify: 'pnpm verify',
        verifyTiers: [
          prose,
          {
            name: 'skills',
            paths: ['skills/**', 'scripts/*-block.md'],
            verify: 'pnpm check && pnpm skills:check'
          }
        ]
      },
      'narrowest first, wider after'
    );
  });

  test('absent and null both mean no tiers', () => {
    accepts({ verify: 'pnpm verify' }, 'absent — the full gate every time');
    accepts({ verifyTiers: null }, 'null — said out loud');
  });

  test('a tier is a name, its patterns and its command — nothing less', () => {
    rejects({ verifyTiers: [] }, 'an empty list declares nothing');
    rejects(
      { verifyTiers: [{ paths: ['docs/**'], verify: 'pnpm check' }] },
      'a tier without a name'
    );
    rejects(
      { verifyTiers: [{ name: 'docs', verify: 'pnpm check' }] },
      'a tier without patterns'
    );
    rejects(
      { verifyTiers: [{ name: 'docs', paths: [], verify: 'pnpm check' }] },
      'a tier whose patterns cover nothing'
    );
    rejects(
      { verifyTiers: [{ name: 'docs', paths: ['docs/**'] }] },
      'a tier without a command'
    );
    rejects(
      { verifyTiers: [{ name: 'docs', paths: ['docs/**'], verify: '' }] },
      'an empty command'
    );
    rejects(
      { verifyTiers: [{ name: 'docs', paths: [''], verify: 'pnpm check' }] },
      'an empty pattern'
    );
  });

  test('rejects shapes that are not an ordered list of tiers', () => {
    rejects(
      { verifyTiers: { prose: { paths: ['docs/**'], verify: 'x' } } },
      'a map loses the order the review walks'
    );
    rejects(
      { verifyTiers: [{ ...prose, paths: 'docs/**' }] },
      'patterns are a list'
    );
    rejects(
      { verifyTiers: [{ ...prose, branch: 'dev' }] },
      'unknown key in a tier'
    );
    rejects({ verifyTiers: ['pnpm check'] }, 'a bare command is not a tier');
  });
});

// verifyRefs names the Git refs the repo's checks read, so every gate-running skill
// carries the same ones into its runner instead of working them out per run. Nothing
// declared carries nothing, which is what every config without the key means.
describe('verify refs — the Git history the gate needs', () => {
  test('a list of ref names sits beside the root verify key', () => {
    accepts(
      { verify: 'pnpm verify', verifyRefs: ['origin/dev', 'origin/main'] },
      'remote-tracking branches'
    );
    accepts({ verifyRefs: ['refs/tags/v1.0.0'] }, 'a full ref name');
  });

  test('absent, null and an empty list all carry nothing', () => {
    accepts({ verify: 'pnpm verify' }, 'absent');
    accepts({ verifyRefs: null }, 'null — said out loud');
    accepts({ verifyRefs: [] }, 'an empty list');
  });

  test('an entry names one ref — not a revision, a pattern or an option', () => {
    rejects({ verifyRefs: 'origin/main' }, 'a bare string');
    rejects({ verifyRefs: ['origin/main', 'origin/main'] }, 'named twice');
    for (const entry of [
      '',
      'origin/my branch',
      'origin/*',
      'HEAD~1',
      'main^{commit}',
      'origin/main:main',
      '--all'
    ])
      rejects({ verifyRefs: [entry] }, `the entry "${entry}"`);
  });
});

// The standing approval refine-issue's autonomous mode needs before it appends its
// blocks to an issue body. Off by default: an autonomous run without it returns the
// proposal and the pending write in its report and writes nothing.
describe("refine-issue's standing approval to append refinement blocks", () => {
  test('global scope grants cannot transfer into the repository', () => {
    const config = (scope: unknown[]) => ({ work: { refine: { scope } } });
    rejects(
      config([
        { tracker: 'github', host: 'github.com', namespace: 'octo' },
        {
          tracker: 'gitlab',
          host: 'git.example.org',
          project: 'group/sub/repo'
        },
        { tracker: 'linear', workspace: 'octo', team: 'ENG', repo: false },
        { tracker: 'local', store: '/checkout/.agents/issues' }
      ]),
      'explicit legacy destinations'
    );
  });

  test('append and whole-body replacement are independent opt-ins', () => {
    accepts({ work: { refine: { append: true } } }, 'the approval granted');
    accepts(
      { work: { refine: { append: false } } },
      'the default, spelled out'
    );
    accepts({ work: { refine: {} } }, 'an empty section — the default applies');
    for (const replaceBody of [true, false]) {
      accepts({ work: { refine: { replaceBody } } }, 'separate decision');
      accepts(
        { work: { refine: { append: true, replaceBody } } },
        'beside append'
      );
    }
    rejects(
      { work: { refine: { replaceBody: 'yes' } } },
      'non-boolean replacement'
    );
    const refine = (
      schema as {
        $defs: {
          workShape: {
            properties: {
              refine?: { properties: Record<string, { default?: unknown }> };
            };
          };
        };
      }
    ).$defs.workShape.properties.refine;
    for (const key of ['append', 'replaceBody'])
      assert.equal(refine?.properties[key]?.default, false, key);
  });

  test('refuses a non-boolean, an unknown key and an approved label it could set', () => {
    rejects(
      { work: { refine: { append: 'yes' } } },
      'a word is not an approval'
    );
    rejects(
      { work: { refine: { append: null } } },
      'null is not a third state'
    );
    rejects(
      { work: { refine: { autoReady: true } } },
      'the approved label stays a human’s — no autoReady key'
    );
  });
});

describe('trust — the root trust policy, which can only tighten', () => {
  test('refine takes the authority rule or always-manual, authority by default', () => {
    accepts(
      { trust: { refine: 'authority' } },
      'the authority rule as written'
    );
    accepts({ trust: { refine: 'manual' } }, 'always manual');
    accepts({ trust: {} }, 'nothing set is the default');
    const property = (
      schema as {
        properties: Record<
          string,
          { properties?: Record<string, { default?: unknown }> }
        >;
      }
    ).properties.trust;
    assert.equal(property?.properties?.refine?.default, 'authority');
  });

  test('no value lets an author below the authority rule through', () => {
    rejects({ trust: { refine: 'everyone' } }, 'a value looser than the rule');
    rejects({ trust: { refine: 'write' } }, 'a permission name, not a policy');
    rejects({ trust: { triage: 'everyone' } }, 'triage is never gated');
    rejects({ trust: 'manual' }, 'a bare string is not the policy');
  });

  test('a profile cannot carry it, so no runner can loosen it', () => {
    rejects(
      { profiles: { unattended: { trust: { refine: 'authority' } } } },
      'trust inside a profile'
    );
    rejects(
      { profiles: { unattended: { trust: { test: 'authority' } } } },
      'the test action inside a profile'
    );
  });

  test('test takes the authority rule or always-manual, authority by default', () => {
    accepts(
      { trust: { test: 'authority' } },
      "an authorized author's head is tested once stage 1 passed"
    );
    accepts(
      { trust: { test: 'manual' } },
      'every head waits for an approval naming it'
    );
    accepts(
      { trust: { refine: 'manual', test: 'authority' } },
      'the two actions are set apart'
    );
    const property = (
      schema as {
        properties: Record<
          string,
          { properties?: Record<string, { default?: unknown }> }
        >;
      }
    ).properties.trust;
    assert.equal(property?.properties?.test?.default, 'authority');
  });

  test('no test value lets an author below the authority rule through', () => {
    rejects({ trust: { test: 'everyone' } }, 'a value looser than the rule');
    rejects({ trust: { test: 'write' } }, 'a permission name, not a policy');
    rejects({ trust: { autoTest: 'write' } }, "the issue's first sketch");
    rejects({ trust: { test: true } }, 'a switch is not a policy');
  });
});

describe('triageInbox — posting is opt-in', () => {
  test('comment is a boolean that defaults to false, cap a positive integer', () => {
    accepts({ triageInbox: { comment: true, cap: 5 } }, 'posting on');
    accepts({ triageInbox: {} }, 'defaults: assess and report only');
    accepts({ triageInbox: false }, 'the skill switched off');
    const shape = (
      schema as {
        $defs: Record<
          string,
          { properties?: Record<string, { default?: unknown }> }
        >;
      }
    ).$defs.triageInboxShape;
    assert.equal(shape?.properties?.comment?.default, false);
  });

  test('a value that is not the switch is refused', () => {
    rejects({ triageInbox: { comment: 'yes' } }, 'a word is not the switch');
    rejects({ triageInbox: { cap: 0 } }, 'a cap of zero');
    rejects({ triageInbox: { labels: true } }, 'no label-writing key exists');
  });
});

describe('superviseRepo — one switch per loop, closing is opt-in', () => {
  const LOOPS = ['refine', 'implement', 'review', 'maintain'] as const;

  test('the section as decided is accepted, and so is each switch alone', () => {
    accepts(
      {
        superviseRepo: {
          refine: true,
          implement: true,
          review: true,
          maintain: true,
          closeAccepted: false
        }
      },
      'every key at its default'
    );
    for (const loop of LOOPS)
      accepts({ superviseRepo: { [loop]: false } }, `${loop} switched off`);
    accepts({ superviseRepo: { closeAccepted: true } }, 'closing on');
    accepts({ superviseRepo: {} }, 'all defaults');
    accepts({ superviseRepo: false }, 'the skill switched off');
  });

  test('every loop is on by default and closing is off', () => {
    const shape = (
      schema as {
        $defs: Record<
          string,
          { properties?: Record<string, { default?: unknown }> }
        >;
      }
    ).$defs.superviseRepoShape;
    for (const loop of LOOPS)
      assert.equal(shape?.properties?.[loop]?.default, true, loop);
    assert.equal(shape?.properties?.closeAccepted?.default, false);
  });

  test('a value that is not a switch, or a loop nobody knows, is refused', () => {
    rejects({ superviseRepo: true }, 'true is not a section');
    rejects({ superviseRepo: { review: 'yes' } }, 'a word is not the switch');
    rejects({ superviseRepo: { closeAccepted: 1 } }, 'a number is not either');
    rejects({ superviseRepo: { release: true } }, 'no such loop');
  });
});

describe('syncTemplate in repository records', () => {
  const acceptsRecord = (record: unknown, note: string) =>
    assert.ok(validateRecords(record), note);
  const rejectsRecord = (record: unknown, note: string) =>
    assert.equal(validateRecords(record), false, note);

  test('offer history must carry a release version', () => {
    acceptsRecord({ featuresOffered: '0.31.0' }, 'a release version');
    for (const featuresOffered of ['latest', '0.31', false])
      rejectsRecord({ featuresOffered }, String(featuresOffered));
  });

  const keep = {
    item: '.github/workflows/ci.yml',
    verdict: 'keep',
    reason: 'this repo runs its gate on a self-hosted runner',
    revision: 'v0.6.0'
  };

  test('a baseline tag alone, or with deviations, is a record', () => {
    acceptsRecord({ syncTemplate: { tag: 'v0.6.0' } }, 'a baseline only');
    acceptsRecord(
      {
        syncTemplate: {
          tag: 'v0.6.0',
          deviations: [
            keep,
            { ...keep, item: 'renovate.json', verdict: 'skip' }
          ]
        }
      },
      'a baseline with a keep and a skip'
    );
  });

  test('the baseline is a release tag, and a record without one says nothing', () => {
    rejectsRecord({ syncTemplate: {} }, 'no baseline tag');
    rejectsRecord(
      { syncTemplate: { tag: 'main' } },
      'a branch is not a release tag'
    );
    rejectsRecord(
      { syncTemplate: { tag: '0.6.0' } },
      'the tags carry a leading v'
    );
    rejectsRecord({ syncTemplate: false }, 'a record, not a switch');
  });

  test('every deviation carries the item, the verdict, the reason and the revision', () => {
    for (const field of ['item', 'verdict', 'reason', 'revision'] as const) {
      const { [field]: _dropped, ...rest } = keep;
      rejectsRecord(
        { syncTemplate: { tag: 'v0.6.0', deviations: [rest] } },
        `a deviation without ${field}`
      );
    }
    rejectsRecord(
      {
        syncTemplate: { tag: 'v0.6.0', deviations: [{ ...keep, reason: '' }] }
      },
      'an empty reason'
    );
    rejectsRecord(
      {
        syncTemplate: {
          tag: 'v0.6.0',
          deviations: [{ ...keep, verdict: 'apply' }]
        }
      },
      'an applied change is not a deviation'
    );
    rejectsRecord(
      {
        syncTemplate: {
          tag: 'v0.6.0',
          deviations: [{ ...keep, revision: 'latest' }]
        }
      },
      'the revision is a release tag'
    );
    rejectsRecord(
      { syncTemplate: { tag: 'v0.6.0', deviations: [{ ...keep, note: 'x' }] } },
      'an unknown field'
    );
  });
});

// The route a client takes to the running app: a client-visible origin plus how it
// is reached. Tunnel-product settings belong to whatever provisions the route, so
// the shape holds those two facts and nothing else.
describe('preview — where a client reaches the app', () => {
  test('an origin and its reachability, at the root or cleared with null', () => {
    accepts(
      { preview: { origin: 'http://localhost:3000', reachability: 'local' } },
      'a local origin with a port'
    );
    accepts(
      {
        preview: {
          origin: 'https://server.tailnet.ts.net',
          reachability: 'private'
        }
      },
      'a private origin without a port'
    );
    accepts(
      {
        preview: {
          origin: 'https://preview.example.com:8443',
          reachability: 'public'
        }
      },
      'a public origin with a port'
    );
    accepts({ preview: null }, 'no route declared');
  });

  test('the origin is scheme, host and port — never a path or a bare host', () => {
    for (const origin of [
      '',
      'localhost:3000',
      'server.tailnet.ts.net',
      'https://preview.example.com/',
      'https://preview.example.com/app',
      'https://preview.example.com?x=1',
      'ftp://preview.example.com',
      'https://'
    ]) {
      rejects({ preview: { origin, reachability: 'public' } }, origin);
    }
  });

  test('the origin is one a URL client can open — an IPv6 literal, a port in range', () => {
    for (const origin of [
      'http://[::1]:3000',
      'http://[::ffff:127.0.0.1]:8080',
      'https://[2001:db8::1]',
      'http://localhost:1',
      'http://localhost:65535',
      'http://192.168.1.255:3000',
      'http://10.0.0.1',
      'https://123.example.com',
      'https://3com.example'
    ]) {
      assert.ok(URL.canParse(origin), `${origin} is a URL`);
      accepts({ preview: { origin, reachability: 'local' } }, origin);
      accepts({ preview: { origin, reachability: 'private' } }, origin);
    }
    for (const origin of [
      'http://localhost:65536',
      'http://localhost:99999',
      'http://localhost:0',
      'http://[1:2]:3000',
      'http://[::1:3000',
      'http://::1:3000',
      'http://[::g]',
      'http://192.168.1.256:3000',
      'http://1.2.3.4.5',
      'http://999.1.1.1',
      'http://preview.123',
      'http://preview.0x1f:3000'
    ]) {
      rejects({ preview: { origin, reachability: 'local' } }, origin);
      rejects({ preview: { origin, reachability: 'private' } }, origin);
    }
  });

  test('reachability is local, private or public — never a tunnel product', () => {
    for (const reachability of ['tailscale', 'cloudflared', 'remote', '']) {
      rejects(
        { preview: { origin: 'https://x.example.com', reachability } },
        reachability
      );
    }
  });

  test('both facts are required, and nothing else is accepted', () => {
    rejects(
      { preview: { origin: 'http://localhost:3000' } },
      'no reachability'
    );
    rejects({ preview: { reachability: 'local' } }, 'no origin');
    rejects(
      {
        preview: {
          origin: 'https://x.example.com',
          reachability: 'public',
          via: 'cloudflared'
        }
      },
      'a tunnel setting beside the route'
    );
  });
});

describe('release routes use only stages', () => {
  test('legacy endpoints are invalid even beside an explicit route', () => {
    rejects({ release: { head: 'dev', stages: ['dev', 'main'] } }, 'head');
    rejects({ release: { base: 'main', stages: ['main'] } }, 'base');
  });

  test('explicit routes support one or more distinct literal branches', () => {
    accepts({ release: { stages: ['main'] } }, 'direct');
    accepts(
      {
        pr: { base: 'dev' },
        release: {
          stages: ['integration/a', 'staging', 'stable'],
          promote: 'auto'
        }
      },
      'custom route independent of pr.base'
    );
    rejects({ release: { stages: [] } }, 'empty chain');
    rejects({ release: { stages: ['dev', 'dev'] } }, 'repeated stage');
    accepts(
      { release: { stages: ['stable'], promote: false } },
      'direct with promotion disabled'
    );
    rejects({ release: { stages: [''] } }, 'empty name');
  });
});
