// The schema is the contract every skill reads through, so what it accepts and
// rejects is worth asserting rather than assuming.
//
// The load-bearing case is the shape/constraint split that profiles required: a
// fragment like {"tracker":"linear"} has to be writable inside a profile while the
// root keeps rejecting it, because the root's if/then demands `linear` and `labels`
// alongside it. Get that wrong in either direction and profiles are unusable or
// the schema stops catching real misconfiguration.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Ajv2020, type AnySchema, type ErrorObject } from 'ajv/dist/2020.js';
import { ROOT } from './helpers.ts';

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

test('repository records accept both owners and refuse preferences', () => {
  const validateRecords = ajv.compile(
    JSON.parse(
      readFileSync(join(ROOT, 'tituskirch-skills.records.schema.json'), 'utf8')
    ) as AnySchema
  );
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
    { declinedProductSkills: ['gitignore-sync'] },
    'refusals are records'
  );
});

describe('configs that actually exist', () => {
  test("this repo's own config validates", () => {
    accepts(
      JSON.parse(readFileSync(join(ROOT, '.tituskirch-skills.json'), 'utf8')),
      '.tituskirch-skills.json'
    );
  });

  test('every test fixture validates', () => {
    const dir = join(ROOT, 'test', 'fixtures');
    const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
    assert.ok(files.length > 0, 'there should be fixtures to check');
    for (const file of files) {
      accepts(JSON.parse(readFileSync(join(dir, file), 'utf8')), file);
    }
  });
});

describe('the private layers validate against the same schema', () => {
  test('a repo-local or global file of designated keys validates', () => {
    accepts(
      {
        $schema:
          'https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json',
        defaultProfile: 'fast',
        attended: false,
        work: { concurrency: 2 },
        profiles: { fast: { work: { concurrency: 8 } } }
      },
      'private layer'
    );
  });

  test('defaultProfile is a non-empty name and never part of a profile', () => {
    rejects({ defaultProfile: '' }, 'empty defaultProfile');
    rejects({ defaultProfile: 3 }, 'numeric defaultProfile');
    rejects(
      { profiles: { ci: { defaultProfile: 'x' } } },
      'defaultProfile inside a profile'
    );
  });
});

describe('profiles accept fragments the root must still reject', () => {
  test('a bare {tracker:linear} is rejected at the root', () => {
    rejects({ issue: { tracker: 'linear' } }, 'root issue without linear.team');
    rejects({ work: { tracker: 'linear' } }, 'root work without linear/labels');
  });

  test('the same fragment is valid inside a profile', () => {
    accepts(
      { profiles: { ci: { issue: { tracker: 'linear' } } } },
      'profile issue fragment'
    );
    accepts(
      { profiles: { ci: { work: { tracker: 'linear' } } } },
      'profile work fragment'
    );
  });

  test('a partial section keeps its siblings optional', () => {
    accepts(
      { profiles: { ci: { work: { branch: 'worktree' } } } },
      'work.branch only'
    );
    accepts({ profiles: { ci: { pr: { base: 'main' } } } }, 'pr.base only');
  });

  test('a profile may disable a skill outright', () => {
    accepts(
      { profiles: { ci: { release: false, mergeDeps: false } } },
      'sections set false'
    );
  });

  test('root keys are allowed in a profile', () => {
    accepts(
      {
        profiles: {
          ci: { verify: 'pnpm check', language: 'de', forge: 'github' }
        }
      },
      'root-level keys'
    );
  });
});

describe('profiles do not become an escape hatch', () => {
  test('types, enums and patterns still apply inside one', () => {
    rejects(
      { profiles: { ci: { release: { promote: 'nope' } } } },
      'invalid enum'
    );
    rejects(
      { profiles: { ci: { work: { branch: 'pr:dev' } } } },
      'branch pattern'
    );
    rejects({ profiles: { ci: { work: { cap: 0 } } } }, 'cap minimum');
    rejects({ profiles: { ci: { verify: '' } } }, 'empty verify');
  });

  test('unknown keys are rejected, in a profile as at the root', () => {
    rejects({ profiles: { ci: { nope: 1 } } }, 'unknown key in profile');
    rejects(
      { profiles: { ci: { work: { nope: 1 } } } },
      'unknown key in a section'
    );
    rejects({ nope: 1 }, 'unknown key at the root');
  });

  test('profiles do not nest and cannot be empty', () => {
    rejects(
      { profiles: { ci: { profiles: { inner: { verify: 'x' } } } } },
      'nested profiles'
    );
    rejects({ profiles: { ci: {} } }, 'an empty profile says nothing');
    rejects({ profiles: {} }, 'an empty profiles object');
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

  test('it can be overlaid in a profile', () => {
    accepts(
      { profiles: { ci: { trustedBots: [{ id: 1, login: 'x' }] } } },
      'profile trustedBots fragment'
    );
  });
});

describe('the reviewing lease label', () => {
  test('accepts a label string or false, like the other lifecycle labels', () => {
    accepts(
      { work: { labels: { reviewing: 'ai: reviewing' } } },
      'reviewing as a label string'
    );
    accepts(
      { work: { labels: { reviewing: false } } },
      'reviewing switched off'
    );
  });

  test('rejects a value that is neither a non-empty string nor false', () => {
    rejects({ work: { labels: { reviewing: '' } } }, 'empty reviewing label');
    rejects({ work: { labels: { reviewing: 1 } } }, 'numeric reviewing label');
    rejects({ work: { labels: { reviewing: true } } }, 'reviewing set true');
  });
});

// The lifecycle keys were renamed with no release accepting both names. The schema
// rejects an old key and its description names the new one, so an editor validating
// against the schema says what to rename it to.
describe('the renamed lifecycle label keys', () => {
  const renamed: [old: string, now: string][] = [
    ['ready', 'approved'],
    ['working', 'implementing'],
    ['reviewRequested', 'awaitingReview'],
    ['needsHuman', 'escalated'],
    ['done', 'accepted']
  ];
  const labels = (
    schema as {
      $defs: {
        workShape: {
          properties: {
            labels: {
              properties: Record<string, { description?: string }>;
            };
          };
        };
      };
    }
  ).$defs.workShape.properties.labels.properties;

  for (const [old, now] of renamed)
    test(`rejects ${old} and names ${now}; accepts ${now}`, () => {
      rejects({ work: { labels: { [old]: 'ai: x' } } }, `the old key ${old}`);
      rejects(
        { profiles: { p: { work: { labels: { [old]: 'ai: x' } } } } },
        `the old key ${old} in a profile`
      );
      accepts({ work: { labels: { [now]: 'ai: x' } } }, `the new key ${now}`);
      accepts({ work: { labels: { [now]: false } } }, `${now} switched off`);
      assert.match(labels[old]?.description ?? '', new RegExp(`\\b${now}\\b`));
    });
});

// The triage flag is a `work.labels.*` key the loops never write. Absent has to keep
// validating, since it means the default, and `false` has to remain expressible as "off".
describe('the needsTriage label', () => {
  test('accepts a label string or false, like the other labels', () => {
    accepts(
      { work: { labels: { needsTriage: 'needs triage' } } },
      'needsTriage as a label string'
    );
    accepts(
      { work: { labels: { needsTriage: false } } },
      'needsTriage switched off'
    );
    accepts(
      { work: { labels: { approved: 'ai: approved' } } },
      'needsTriage omitted entirely'
    );
  });

  test('rejects a value that is neither a non-empty string nor false', () => {
    rejects(
      { work: { labels: { needsTriage: '' } } },
      'empty needsTriage label'
    );
    rejects(
      { work: { labels: { needsTriage: 1 } } },
      'numeric needsTriage label'
    );
    rejects(
      { work: { labels: { needsTriage: true } } },
      'needsTriage set true'
    );
  });
});

// The hold is a second marker the loops never write: it parks an issue beside any state.
describe('the hold label', () => {
  test('accepts a label string or false, and may be omitted', () => {
    accepts(
      { work: { labels: { hold: 'ai: hold' } } },
      'hold as a label string'
    );
    accepts({ work: { labels: { hold: false } } }, 'hold switched off');
    accepts({ work: { labels: {} } }, 'hold omitted entirely');
  });

  test('rejects a value that is neither a non-empty string nor false', () => {
    rejects({ work: { labels: { hold: '' } } }, 'empty hold label');
    rejects({ work: { labels: { hold: true } } }, 'hold set true');
  });
});

// The two states before `approved` are refine-issue's own: one while a pass runs, one while
// its brief waits for a human.
describe('the refinement states before approved', () => {
  for (const key of ['refining', 'awaitingApproval']) {
    test(`${key} accepts a label string or false`, () => {
      accepts(
        { work: { labels: { [key]: 'ai: some state' } } },
        `${key} as a label string`
      );
      accepts({ work: { labels: { [key]: false } } }, `${key} switched off`);
    });

    test(`${key} rejects a value that is neither a non-empty string nor false`, () => {
      rejects({ work: { labels: { [key]: '' } } }, `empty ${key} label`);
      rejects({ work: { labels: { [key]: true } } }, `${key} set true`);
    });
  }
});

describe('the labels a tracker may not have yet', () => {
  const labels = (
    schema as {
      $defs: {
        workShape: {
          properties: {
            labels: { properties: Record<string, { default?: unknown }> };
          };
        };
      };
    }
  ).$defs.workShape.properties.labels.properties;
  for (const [key, label] of [
    ['needsTriage', 'needs triage'],
    ['refining', 'ai: refining'],
    ['awaitingApproval', 'ai: awaiting approval'],
    ['reviewing', 'ai: reviewing'],
    ['hold', 'ai: hold']
  ] as const)
    test(`${key} defaults to "${label}"`, () => {
      assert.equal(labels[key]?.default, label);
    });
});

// `cap` bounds the run, `concurrency` the moment. The pair only earns its keep if
// omitting `concurrency` stays valid — that absence is what makes it default to `cap`,
// and a schema that required it would break every config written before it existed.
describe('the concurrency bound beside the run cap', () => {
  test('it is optional, and an integer of at least one when present', () => {
    accepts({ work: { cap: 20 } }, 'cap alone — concurrency defaults to it');
    accepts({ work: { cap: 20, concurrency: 3 } }, 'the pair the key is for');
    accepts({ work: { concurrency: 1 } }, 'concurrency alone');
    accepts(
      { work: { cap: 2, concurrency: 8 } },
      'above cap is legal and simply inert — the lower of the two wins'
    );
  });

  test('it takes the same shape as cap, and no looser', () => {
    rejects({ work: { concurrency: 0 } }, 'concurrency minimum');
    rejects({ work: { concurrency: 2.5 } }, 'not an integer');
    rejects({ work: { concurrency: false } }, 'not a labelOrOff');
    rejects({ work: { concurrency: '3' } }, 'not a numeric string');
  });

  test('it can be overlaid in a profile, like every other work key', () => {
    accepts(
      { profiles: { ci: { work: { concurrency: 4 } } } },
      'profile concurrency fragment'
    );
    rejects(
      { profiles: { ci: { work: { concurrency: 0 } } } },
      'the minimum still applies inside a profile'
    );
  });
});

// A declined feature is written as an explicit false, so a feature key whose on-value
// is an object (a schedule) has to accept false beside it; and the catalogue version
// the last offer showed is recorded once, at the root, so the next run can tell an
// update's new features from ones already offered.
describe('recording feature decisions', () => {
  test('CI substitution takes an explicit decline or a workflow and complete job list', () => {
    const verifyCi = { workflow: 'verify.yml', jobs: ['Verify'] };
    accepts({ verifyCi: false }, 'the recorded decline');
    accepts({ verifyCi }, 'the opted-in policy');
    accepts({ profiles: { ci: { verifyCi } } }, 'a committed profile policy');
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

  test('a schedule can be declined with false, taken as true, or given as a map', () => {
    accepts({ maintainRepo: { schedule: false } }, 'the recorded decline');
    accepts(
      { maintainRepo: { schedule: { 'update-deps': { days: 7 } } } },
      'the on-value'
    );
    accepts({ maintainRepo: { schedule: true } }, 'the default schedule');
    rejects({ maintainRepo: { schedule: [] } }, 'an array is not a schedule');
  });

  test('the last offered catalogue version is a release version at the root', () => {
    accepts({ featuresOffered: '0.31.0' }, 'a release version');
    rejects({ featuresOffered: 'latest' }, 'not a version');
    rejects({ featuresOffered: '0.31' }, 'not a full version');
    rejects({ featuresOffered: false }, 'not a switch');
  });

  test('a profile cannot fake the last offer', () => {
    rejects(
      { profiles: { ci: { featuresOffered: '0.31.0' } } },
      'the marker belongs to the base config only'
    );
  });
});

// work.loop paces a repeating driver between drains. Both keys are optional and
// independent — a repo tuning the poll interval must not be forced to restate the
// backstop — and both are whole seconds, so the seconds/milliseconds mix-up that a
// bare number invites is at least caught at the "0 means spin" end.
describe('the loop pacing keys', () => {
  test('accepts either key alone, and both together', () => {
    accepts({ work: { loop: { wait: 120 } } }, 'wait alone');
    accepts({ work: { loop: { maxWait: 600 } } }, 'maxWait alone');
    accepts({ work: { loop: { wait: 60, maxWait: 300 } } }, 'both keys');
    accepts({ work: { loop: {} } }, 'an empty loop section');
  });

  test('rejects a non-positive, fractional or misspelled value', () => {
    rejects({ work: { loop: { wait: 0 } } }, 'a wait of zero');
    rejects({ work: { loop: { maxWait: -1 } } }, 'a negative maxWait');
    rejects({ work: { loop: { wait: 1.5 } } }, 'a fractional wait');
    rejects({ work: { loop: { interval: 120 } } }, 'an unknown loop key');
  });

  test('it is writable inside a profile, like every other work key', () => {
    accepts(
      { profiles: { ci: { work: { loop: { wait: 300 } } } } },
      'loop fragment in a profile'
    );
  });
});

// `mode` says how the wait is *paced*, where `wait`/`maxWait` say how long — three
// named strategies rather than a number, so an unknown one has to be caught here
// instead of being read as "some pacing nobody implements". Omitting it has to keep
// validating too: `auto` is the default, and every config written before this key
// existed means exactly that.
describe('the loop pacing mode', () => {
  test('accepts each of the three modes, and omitting it entirely', () => {
    accepts({ work: { loop: { mode: 'fixed' } } }, 'the portable floor');
    accepts({ work: { loop: { mode: 'adaptive' } } }, 'tracker-driven backoff');
    accepts({ work: { loop: { mode: 'auto' } } }, 'the heartbeat default');
    accepts(
      { work: { loop: { wait: 120 } } },
      'mode omitted — it defaults to auto'
    );
  });

  test('rejects a mode that is not one of the three', () => {
    rejects({ work: { loop: { mode: 'event' } } }, 'an unimplemented mode');
    rejects({ work: { loop: { mode: 'Auto' } } }, 'the wrong case');
    rejects({ work: { loop: { mode: '' } } }, 'an empty mode');
    rejects({ work: { loop: { mode: false } } }, 'mode is not a labelOrOff');
  });

  test('it is writable inside a profile, like the pacing numbers', () => {
    accepts(
      { profiles: { ci: { work: { loop: { mode: 'fixed' } } } } },
      'mode fragment in a profile'
    );
    rejects(
      { profiles: { ci: { work: { loop: { mode: 'event' } } } } },
      'the enum still applies inside a profile'
    );
  });
});

// ADR-0018 split the tail of the Linear map in two: `accepted` is what the review
// verdict writes, `done` is the shipped state no work skill writes. The keys are
// independent — a repo can map either, both, or neither — because a config that maps
// only `accepted` has to keep validating while its accept verdict quietly writes no state
// at all. That is the migration path, so the schema must not turn it into an error.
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

// ADR-0023 added a third tracker whose store is a directory of committed files. The
// asymmetry worth pinning is that `local` needs no companion key: `linear` cannot be
// used without a team, because a team name is underivable, while every local key has a
// default. So a bare {tracker:"local"} has to validate at the ROOT — not only inside a
// profile, which is where the bare linear fragment is confined.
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
      { work: { tracker: 'local', labels: { approved: 'ai: approved' } } },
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
  test('accepts either mode, at the root and in a profile', () => {
    accepts({ work: { feedback: 'pr' } }, 'feedback on the pull request');
    accepts(
      { work: { feedback: 'issue' } },
      "feedback in the issue's comments"
    );
    accepts(
      { profiles: { ci: { work: { feedback: 'pr' } } } },
      'a profile may switch the destination for its context'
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

// work.review.timeout bounds the one wait the review *unit* performs — the CI run it
// starts by marking a draft PR ready. It has to be optional (600 s is the default, and
// every config predates the key) and it has to sit beside maxRounds rather than reuse
// work.loop.*, which is the drain's backpressure pacing and explicitly not the unit's.
describe('the review CI-wait timeout', () => {
  test('accepts it alone, beside maxRounds, and inside a profile', () => {
    accepts({ work: { review: { timeout: 900 } } }, 'timeout alone');
    accepts(
      { work: { review: { maxRounds: 3, timeout: 600 } } },
      'both review keys together'
    );
    accepts(
      { work: { review: { maxRounds: 3 } } },
      'omitting it stays valid — it defaults to 600'
    );
    accepts(
      { profiles: { ci: { work: { review: { timeout: 1800 } } } } },
      'a slower CI context may raise it for itself'
    );
  });

  test('rejects a non-positive, fractional or misspelled value', () => {
    rejects({ work: { review: { timeout: 0 } } }, 'a timeout of zero');
    rejects({ work: { review: { timeout: -1 } } }, 'a negative timeout');
    rejects({ work: { review: { timeout: 1.5 } } }, 'a fractional timeout');
    rejects({ work: { review: { timeout: '600' } } }, 'a numeric string');
    rejects({ work: { review: { ciTimeout: 600 } } }, 'an unknown review key');
    rejects(
      { profiles: { ci: { work: { review: { timeout: 0 } } } } },
      'the minimum still applies inside a profile'
    );
  });
});

// work.review.blockOn only ever ADDS to the three blockers every review applies: a red
// gate, an unmet approved requirement and a severe reachable defect are a floor, not a
// default a repo could replace. So the key takes the two optional kinds and nothing else —
// naming a floor kind would read as if leaving it out switched it off.
describe('the review blocking policy', () => {
  test('accepts the optional kinds, alone, together, empty and inside a profile', () => {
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
      { work: { review: { maxRounds: 3, timeout: 600, blockOn: [] } } },
      'beside the other review keys'
    );
    accepts(
      { profiles: { strict: { work: { review: { blockOn: ['style'] } } } } },
      'a profile may tighten it for itself'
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
    rejects(
      { profiles: { strict: { work: { review: { blockOn: ['gate'] } } } } },
      'the floor stays out of a profile too'
    );
  });
});

describe('deprecated review ceilings', () => {
  test('accepts it alone, beside maxRounds, and inside a profile', () => {
    accepts({ work: { review: { hardCap: 5 } } }, 'hardCap alone');
    accepts(
      { work: { review: { maxRounds: 3, hardCap: 8 } } },
      'beside maxRounds'
    );
    accepts({ work: { review: { maxRounds: 3 } } }, 'a blocking ceiling alone');
    accepts(
      { profiles: { ci: { work: { review: { hardCap: 10 } } } } },
      'a profile may retain a value above the internal bound'
    );
  });

  test('rejects a non-positive, fractional or non-numeric value', () => {
    rejects({ work: { review: { hardCap: 0 } } }, 'a cap of zero');
    rejects({ work: { review: { hardCap: -1 } } }, 'a negative cap');
    rejects({ work: { review: { hardCap: 2.5 } } }, 'a fractional cap');
    rejects({ work: { review: { hardCap: '5' } } }, 'a numeric string');
    rejects(
      { work: { review: { hardCap: false } } },
      'the brake cannot be off'
    );
  });
});

// work.review.hints routes what no longer blocks. Its defaults write nothing to the
// tracker, so every value that does — a follow-up issue per hint, a collection issue —
// is something a repo spells out, per hint kind. The kinds are blockOn's two optional
// ones: the floor kinds always block, so they never reach the routing.
describe('the review hint routing', () => {
  test('accepts each setting alone, all together, and inside a profile', () => {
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
        profiles: {
          unattended: {
            work: {
              review: {
                hints: {
                  duringRound: 'ignore',
                  onDone: 'drop',
                  followUp: { hardening: 'issue' }
                }
              }
            }
          }
        }
      },
      'a profile can retain legacy modes alongside an independent route'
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

// work.lock.staleAfter turns "hours, not minutes" into a number two runs can agree on. It
// is optional (every config predates it, and 14400 s is the default), it is seconds like the
// other waits, and it sits under its own key: work.loop.* paces a drain, this judges a lock.
describe('the stale window of the single-flight locks', () => {
  test('accepts it alone, beside the loop settings, and inside a profile', () => {
    accepts(
      { work: { lock: { staleAfter: 14400 } } },
      'the default, spelled out'
    );
    accepts(
      { work: { lock: { staleAfter: 3600 }, loop: { mode: 'auto' } } },
      'beside the pacing keys'
    );
    accepts(
      { work: { lock: {} } },
      'an empty lock section — the default applies'
    );
    accepts(
      { profiles: { ci: { work: { lock: { staleAfter: 28800 } } } } },
      'a longer window for one context'
    );
  });

  test('rejects a window below a minute, a fraction, a string and an unknown key', () => {
    rejects({ work: { lock: { staleAfter: 0 } } }, 'a window of zero');
    rejects(
      { work: { lock: { staleAfter: 59 } } },
      'a window shorter than a minute'
    );
    rejects({ work: { lock: { staleAfter: 3600.5 } } }, 'a fractional window');
    rejects({ work: { lock: { staleAfter: '4h' } } }, 'a duration string');
    rejects(
      { work: { lock: { reclaim: true } } },
      'an unknown lock key — nothing here reclaims'
    );
    rejects(
      { profiles: { ci: { work: { lock: { staleAfter: 1 } } } } },
      'the minimum still applies inside a profile'
    );
  });
});

// The forge axis was designed to take a second forge additively, and GitLab is the
// first to dock. Both halves are asserted here because the axis is only useful if the
// two move together: the enum has to widen, and the host has to be sayable — a
// self-hosted instance is the normal GitLab deployment, not the edge case.
describe('the GitLab forge', () => {
  test('the forge axis accepts either forge, at the root and in a profile', () => {
    accepts({ forge: 'github' }, 'the forge that was already there');
    accepts({ forge: 'gitlab' }, 'the second forge docking on the axis');
    accepts(
      { profiles: { ci: { forge: 'gitlab' } } },
      'a profile may switch the forge for its context'
    );
  });

  test('an unimplemented forge is still rejected', () => {
    rejects({ forge: 'gitea' }, 'no third forge is implemented');
    rejects({ forge: '' }, 'an empty forge');
    rejects({ forge: false }, 'forge is not a disable switch — it is an axis');
  });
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
    accepts(
      { forge: 'gitlab' },
      'the stop is a runtime rule, not a schema constraint'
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

  test('it is writable inside a profile, like every other section', () => {
    accepts(
      {
        profiles: {
          ci: {
            mergeDeps: { gitlab: { bot: { id: 4207, login: 'renovate' } } }
          }
        }
      },
      'profile mergeDeps fragment'
    );
    rejects(
      { profiles: { ci: { mergeDeps: { gitlab: { bot: { id: 4207 } } } } } },
      'the constraint still applies inside a profile'
    );
  });
});

// The host is a per-repo fact on both forges: self-hosted GitLab is the normal
// deployment and GitHub Enterprise has the same shape. It has to be omittable, since
// resolution falls back to the repo's own remote and then to the CLI's own default.
describe('the forge host', () => {
  test('it is an optional hostname, and null says "derive it"', () => {
    accepts({ forgeHost: 'gitlab.example.com' }, 'a self-hosted instance');
    accepts({ forgeHost: 'github.example.com' }, 'GitHub Enterprise');
    accepts({ forgeHost: null }, 'explicitly derived');
    accepts(
      { forge: 'gitlab' },
      'omitted — derived from the remote or the CLI'
    );
  });

  test('it is a bare hostname, never a URL or an empty string', () => {
    rejects({ forgeHost: '' }, 'an empty host');
    rejects({ forgeHost: 'https://gitlab.example.com' }, 'a URL, not a host');
    rejects({ forgeHost: 'gitlab.example.com/group' }, 'a path, not a host');
    rejects({ forgeHost: 1 }, 'a numeric host');
  });

  test('it can be overlaid in a profile, like every other root key', () => {
    accepts(
      { profiles: { ci: { forgeHost: 'gitlab.example.com' } } },
      'profile forgeHost fragment'
    );
    rejects(
      { profiles: { ci: { forgeHost: '' } } },
      'the constraint still applies inside a profile'
    );
  });
});

// GitLab docks on the tracker axis the way `local` did (ADR-0023): a third driver
// meeting the same contract. Like `github` and unlike `linear`, it needs no companion
// key — the project is the repo and its labels are flat — so a bare fragment has to
// validate at the ROOT, not only inside a profile.
describe('the GitLab issue tracker', () => {
  test('a bare {tracker:gitlab} is valid at the root, like github', () => {
    accepts({ issue: { tracker: 'gitlab' } }, 'root issue, no companion key');
    accepts({ work: { tracker: 'gitlab' } }, 'root work, no companion key');
  });

  test('the linear constraints are not extended to it', () => {
    accepts(
      { work: { tracker: 'gitlab', labels: { approved: 'ai: approved' } } },
      'no linear/labels.repo/statuses demanded of a gitlab tracker'
    );
  });

  test('it is writable inside a profile, like every other tracker', () => {
    accepts(
      { profiles: { ci: { work: { tracker: 'gitlab' } } } },
      'profile work fragment'
    );
  });
});

// grillWith names the interview skill this repo's skills drive when they put a
// question to a human, at the root because several of them do (issue, refine-issue
// and decide) and an interview style is a property of the repo. It names a *skill*,
// not a mode, so a round-based engine docks by having its name typed here — no
// schema change, no release.
describe('the interview engine', () => {
  test('a skill name is what the key takes', () => {
    accepts({ grillWith: 'grilling' }, 'the default engine, named explicitly');
    accepts(
      { grillWith: 'batch-grilling' },
      'a second engine docks by name alone'
    );
  });

  test('off is spelled either way, and absent is not off', () => {
    accepts({ grillWith: null }, 'null — never grill');
    accepts({ grillWith: false }, "false — the repo's other spelling for off");
    accepts({ language: 'en' }, 'absent — drive grilling when installed');
  });

  test('a profile may switch the engine for its context', () => {
    accepts(
      { grillWith: 'grilling', profiles: { ci: { grillWith: null } } },
      'an unattended context never grills'
    );
  });

  test('rejects what cannot name a skill', () => {
    rejects({ grillWith: '' }, 'empty skill name');
    rejects({ grillWith: true }, 'true names no skill');
    rejects({ grillWith: ['grilling'] }, 'one engine, not a list');
    rejects({ grillWith: { skill: 'grilling' } }, 'a name, not an object');
  });
});

// work.resolveConflictsWith and work.diagnoseWith name the two skills implement-issue
// drives as optional calls. They sit in `work`, not at the root beside grillWith,
// because only the work loop drives either one; their three states match grillWith's.
describe('the work loop’s conflict and diagnosis skills', () => {
  const KEYS = ['resolveConflictsWith', 'diagnoseWith'] as const;

  for (const key of KEYS) {
    test(`${key} takes a skill name`, () => {
      accepts({ work: { [key]: 'some-skill' } }, `${key} names a skill`);
    });

    test(`${key} is switched off either way, and absent is not off`, () => {
      accepts({ work: { [key]: null } }, `${key}: null — never drive one`);
      accepts({ work: { [key]: false } }, `${key}: false — never drive one`);
      accepts({ work: { cap: 3 } }, `${key} absent — today's skill`);
    });

    test(`${key} is writable inside a profile`, () => {
      accepts(
        { profiles: { ci: { work: { [key]: false } } } },
        `a profile turns ${key} off`
      );
    });

    test(`${key} rejects what cannot name a skill`, () => {
      rejects({ work: { [key]: '' } }, `${key}: empty skill name`);
      rejects({ work: { [key]: true } }, `${key}: true names no skill`);
      rejects(
        { work: { [key]: ['some-skill'] } },
        `${key}: one skill, not a list`
      );
      rejects(
        { work: { [key]: { skill: 'x' } } },
        `${key}: a name, not an object`
      );
    });
  }

  test('neither key is a root key', () => {
    rejects(
      { resolveConflictsWith: 'some-skill' },
      'root resolveConflictsWith'
    );
    rejects({ diagnoseWith: 'some-skill' }, 'root diagnoseWith');
  });
});

// docs.render names the rendering target a repo's docs/ tree is published through,
// and it is *declared* rather than detected: duxt is multi-repo, so a tree pulled into
// someone else's site carries no dependency to detect and would be read as portable —
// writing the wrong contract into exactly the tree that needs the other one. Absent has
// to stay valid and has to mean the portable default, since that is what every config
// written before the key existed means, and `null` has to be sayable so a profile can
// switch the mode back off for its context.
test('new config rejects the retired docs preset in the base and profiles', () => {
  rejects({ docs: { preset: 'package' } }, 'retired base key');
  rejects(
    { profiles: { ci: { docs: { preset: 'cli' } } } },
    'retired profile key'
  );
});

describe('the docs render mode', () => {
  test('accepts the one target, at the root and in a profile', () => {
    accepts({ docs: { render: 'duxt' } }, 'the mode the key exists for');
    accepts(
      { profiles: { ci: { docs: { render: 'duxt' } } } },
      'a profile may switch the target for its context'
    );
  });

  test('omitting it stays valid — absent is the portable default', () => {
    accepts({ docs: { language: 'en' } }, 'no render key');
    accepts({ docs: { render: null } }, 'null — portable, said out loud');
    accepts(
      {
        docs: { render: 'duxt' },
        profiles: { ci: { docs: { render: null } } }
      },
      'a profile turning the mode back off'
    );
  });

  test('rejects a target nothing implements, and anything but a name', () => {
    accepts({ docs: false }, 'the whole section off is unaffected');
    rejects({ docs: { render: 'nuxt-content' } }, 'no second target exists');
    rejects(
      { docs: { render: 'portable' } },
      'portable is absence, not a name'
    );
    rejects({ docs: { render: '' } }, 'an empty target');
    rejects(
      { docs: { render: true } },
      'render is not a switch — it names a target'
    );
    rejects({ docs: { render: ['duxt'] } }, 'one target, not a list');
    rejects(
      { profiles: { ci: { docs: { render: 'nuxt-content' } } } },
      'the enum still applies inside a profile'
    );
  });
});

describe('the hosted docs URL', () => {
  test('accepts a published docs URL with a project path', () => {
    accepts(
      { docs: { url: 'https://docs.example.com/projects/cli/' } },
      'the docs site may be hosted under a path'
    );
  });

  test('accepts a docs URL in a profile beside a declared render mode', () => {
    accepts(
      {
        profiles: {
          ci: { docs: { render: 'duxt', url: 'https://docs.example.com/' } }
        }
      },
      'a profile can declare its hosted docs'
    );
  });

  test('requires a web URL when docs.url is present', () => {
    for (const url of ['', '/docs', 'https://', 'file:///docs', true]) {
      rejects({ docs: { url } }, `invalid hosted docs URL ${url}`);
    }
  });
});

describe('manifest chat links', () => {
  test('accepts a chat URL in the base config or a profile', () => {
    const links = { chat: 'https://discord.gg/example' };
    accepts({ links }, 'a project chat URL');
    accepts({ profiles: { community: { links } } }, 'a profile chat URL');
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
      { docs: { render: 'duxt', locales: ['de-DE'] } },
      'alongside the other docs keys'
    );
  });

  test('absent is single-locale, and stays valid', () => {
    accepts({ docs: {} }, 'no locales key at all');
    accepts({ docs: { language: 'en' } }, 'a default locale and nothing else');
  });

  test('a profile may list locales for its own context', () => {
    accepts(
      { profiles: { ci: { docs: { locales: ['de-DE'] } } } },
      'a docs fragment carrying only locales'
    );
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

// `work` takes its team from `issue` where it names none, so a Linear queue may too. A
// tracker that is inherited as well requires nothing: triage and refinement read `work`
// without a queue, and a private layer or a profile may set a single key of it.
describe('a Linear queue and the team of issue', () => {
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
  });

  test('its statuses and its repo label are still required', () => {
    rejects({ issue, work: { ...work, linear: {} } }, 'no statuses');
    rejects({ issue, work: { ...work, labels: {} } }, 'no repo label');
  });

  test('an inherited tracker requires nothing of work', () => {
    const label = { labels: queue.labels };
    const partial = { concurrency: 2 };
    accepts({ issue, work: label }, 'a repo label alone');
    accepts(
      { issue, work: label, profiles: { queue: { work: queue } } },
      'the same with a queue profile'
    );
    accepts({ issue, work: queue }, 'that profile selected');
    accepts(
      { issue, profiles: { fast: { work: partial } } },
      'a profile with one key of work'
    );
    accepts({ work: partial }, 'a private layer with one key of work');
    accepts({ issue, work: partial }, 'either of the two, resolved');
    accepts(
      { issue, work: queue, profiles: { fast: { work: partial } } },
      'a complete queue with that profile'
    );
    accepts({ issue, work: { ...queue, ...partial } }, 'the same, resolved');
  });
});

describe('nothing about existing configs changed', () => {
  test('a config with no profiles key is still valid', () => {
    accepts({ language: 'en', pr: { base: 'dev' } }, 'plain config');
    accepts({}, 'empty config');
  });

  test('a complete linear config still validates at the root', () => {
    accepts(
      {
        issue: { tracker: 'linear', linear: { team: 'ENG' } },
        work: {
          tracker: 'linear',
          linear: { team: 'ENG', statuses: ['Todo'] },
          labels: { repo: 'repo: x' }
        }
      },
      'linear with everything its if/then requires'
    );
  });
});

// A Linear connection reaches exactly one workspace, so a repo in a second one
// names it. The key is optional — one workspace stays a valid, unchanged config —
// but it is a URL key or id, never a URL.
describe('the Linear workspace key', () => {
  const linearIssue = (linear: Record<string, unknown>) => ({
    issue: { tracker: 'linear', linear: { team: 'ENG', ...linear } }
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

test('the deprecated dependency check still validates in base and profile config', () => {
  accepts(
    {
      verify: 'pnpm verify',
      mergeDeps: { verify: 'pnpm audit' },
      profiles: { ci: { mergeDeps: { verify: 'pnpm audit --prod' } } }
    },
    'legacy dependency check'
  );
});

describe('attended — whether a human is at the terminal', () => {
  test('a root boolean, true by default', () => {
    accepts({ attended: false }, 'nobody at the terminal');
    accepts({ attended: true }, 'attended, said out loud');
    accepts({}, 'absent is attended');
    const property = (
      schema as { properties: Record<string, { default?: unknown }> }
    ).properties.attended;
    assert.equal(property?.default, true, 'the default is attended');
  });

  test('anything but a boolean is refused', () => {
    rejects({ attended: 'no' }, 'a word is not the switch');
    rejects({ attended: null }, 'null is not a third state');
    rejects({ attended: 0 }, 'a number is not the switch');
  });

  test('the published unattended profile is a valid overlay', () => {
    accepts(
      { profiles: { unattended: { attended: false } } },
      'the copyable unattended profile'
    );
    rejects(
      { profiles: { unattended: { attended: 'false' } } },
      'a string inside a profile'
    );
  });
});

describe('maintainRepo.schedule: opt-in per step, whole days', () => {
  test('a schedule of known steps validates, and so does false', () => {
    accepts(
      {
        maintainRepo: {
          schedule: {
            'merge-deps': { days: 1 },
            'update-deps': { days: 7 },
            'sync-manifest-links': { days: 30 },
            'write-docs': { days: 30 }
          }
        }
      },
      'a schedule'
    );
    accepts({ maintainRepo: {} }, 'nothing scheduled');
    accepts({ maintainRepo: false }, 'the skill switched off');
  });

  test('it can be overlaid in a profile', () => {
    accepts(
      {
        profiles: {
          unattended: {
            maintainRepo: { schedule: { 'compact-readme': { days: 30 } } }
          }
        }
      },
      'profile maintainRepo fragment'
    );
  });

  test('a step the pass does not have, or an interval that is not whole days, is rejected', () => {
    rejects(
      { maintainRepo: { schedule: { 'prune-branches': { days: 7 } } } },
      'a skill that is not a step of the pass'
    );
    rejects(
      { maintainRepo: { schedule: { 'update-deps': { days: 0 } } } },
      'zero days'
    );
    rejects(
      { maintainRepo: { schedule: { 'update-deps': { days: 1.5 } } } },
      'a fraction'
    );
    rejects(
      { maintainRepo: { schedule: { 'update-deps': 7 } } },
      'a bare number'
    );
    rejects(
      { maintainRepo: { schedule: { 'update-deps': {} } } },
      'no interval'
    );
    rejects(
      {
        maintainRepo: { schedule: { 'update-deps': { days: 7, paths: ['x'] } } }
      },
      'per-repo paths — fixed in the catalogue until there is evidence they are needed'
    );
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

  test('a profile may set or clear the tiers for its context', () => {
    accepts(
      { profiles: { ci: { verifyTiers: [prose] } } },
      'a profile declares tiers'
    );
    accepts(
      { verifyTiers: [prose], profiles: { ci: { verifyTiers: null } } },
      'a profile clears them'
    );
    rejects(
      { profiles: { ci: { verifyTiers: [{ name: 'prose' }] } } },
      'a profile tier is still a whole tier'
    );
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

  test('a profile may set or clear them for its context', () => {
    accepts(
      {
        verifyRefs: ['origin/main'],
        profiles: { ci: { verifyRefs: null }, fork: { verifyRefs: ['main'] } }
      },
      'cleared in one profile, replaced in another'
    );
    rejects(
      { profiles: { ci: { verifyRefs: 'origin/main' } } },
      'a profile holds a list too'
    );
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
  test('global scope names exact forge, workspace or store destinations', () => {
    const config = (scope: unknown[]) => ({ work: { refine: { scope } } });
    accepts(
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
      'one scope can list multiple explicit destinations'
    );
    for (const scope of [
      { tracker: 'github', namespace: 'octo' },
      { tracker: 'github', host: 'github.com', namespace: '*' },
      { tracker: 'github', host: 'github.com', project: 'a/b', namespace: 'a' },
      { tracker: 'linear', workspace: 'octo' },
      { tracker: 'local', store: '.agents/issues' }
    ])
      rejects(config([scope]), 'an incomplete or ambiguous scope');
  });

  test('a boolean under work.refine, off by default, sayable in a profile', () => {
    accepts({ work: { refine: { append: true } } }, 'the approval granted');
    accepts(
      { work: { refine: { append: false } } },
      'the default, spelled out'
    );
    accepts({ work: { refine: {} } }, 'an empty section — the default applies');
    accepts(
      {
        profiles: {
          unattended: { attended: false, work: { refine: { append: true } } }
        }
      },
      'granted only for the unattended runner'
    );
    const refine = (
      schema as {
        $defs: {
          workShape: {
            properties: {
              refine?: { properties: { append?: { default?: unknown } } };
            };
          };
        };
      }
    ).$defs.workShape.properties.refine;
    assert.equal(refine?.properties.append?.default, false, 'off by default');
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

  test('it can be overlaid in a profile', () => {
    accepts(
      { profiles: { unattended: { triageInbox: { comment: true } } } },
      'profile triageInbox fragment'
    );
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

  test('it can be overlaid in a profile', () => {
    accepts(
      { profiles: { night: { superviseRepo: { maintain: false } } } },
      'profile superviseRepo fragment'
    );
    accepts(
      { profiles: { night: { superviseRepo: false } } },
      'switched off in a profile'
    );
  });
});

// sync-template's committed record: the scaffold release tag the repo was last synced
// to, and one entry per change a human decided not to take. It is a record of facts,
// not a setting, so it has one home — the base config — and no switch.
describe('syncTemplate — the baseline tag and the deviations held against it', () => {
  const keep = {
    item: '.github/workflows/ci.yml',
    verdict: 'keep',
    reason: 'this repo runs its gate on a self-hosted runner',
    revision: 'v0.6.0'
  };

  test('a baseline tag alone, or with deviations, is a record', () => {
    accepts({ syncTemplate: { tag: 'v0.6.0' } }, 'a baseline only');
    accepts(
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
    rejects({ syncTemplate: {} }, 'no baseline tag');
    rejects({ syncTemplate: { tag: 'main' } }, 'a branch is not a release tag');
    rejects({ syncTemplate: { tag: '0.6.0' } }, 'the tags carry a leading v');
    rejects({ syncTemplate: false }, 'a record, not a switch');
  });

  test('every deviation carries the item, the verdict, the reason and the revision', () => {
    for (const field of ['item', 'verdict', 'reason', 'revision'] as const) {
      const { [field]: _dropped, ...rest } = keep;
      rejects(
        { syncTemplate: { tag: 'v0.6.0', deviations: [rest] } },
        `a deviation without ${field}`
      );
    }
    rejects(
      {
        syncTemplate: { tag: 'v0.6.0', deviations: [{ ...keep, reason: '' }] }
      },
      'an empty reason'
    );
    rejects(
      {
        syncTemplate: {
          tag: 'v0.6.0',
          deviations: [{ ...keep, verdict: 'apply' }]
        }
      },
      'an applied change is not a deviation'
    );
    rejects(
      {
        syncTemplate: {
          tag: 'v0.6.0',
          deviations: [{ ...keep, revision: 'latest' }]
        }
      },
      'the revision is a release tag'
    );
    rejects(
      { syncTemplate: { tag: 'v0.6.0', deviations: [{ ...keep, note: 'x' }] } },
      'an unknown field'
    );
  });

  test('a profile cannot overlay the record', () => {
    rejects(
      { profiles: { ci: { syncTemplate: { tag: 'v0.6.0' } } } },
      'the record belongs to the base config only'
    );
  });
});

describe('launcher and agents name how workers start and what they run', () => {
  test('a worker is client:model with an optional effort', () => {
    accepts(
      {
        launcher: 'hc',
        agents: {
          'implement-issue': { run: 'claude:opus@high' },
          'review-issue': { run: 'codex:gpt-6.3-astra@xhigh' }
        }
      },
      'claude and codex workers under hc'
    );
    accepts(
      { agents: { 'review-issue': { run: 'claude:claude-opus-5-5' } } },
      'a worker without an effort'
    );
    accepts(
      {
        agents: {
          'implement-issue': { run: 'opencode:anthropic/claude-opus-5-5@max' }
        }
      },
      'an opencode model carries its provider'
    );
    accepts({ launcher: 'builtin' }, 'the default launcher, spelled out');
  });

  test('a launcher outside the known set is rejected', () => {
    rejects({ launcher: 'tmux' }, 'an unknown launcher');
    rejects({ launcher: 'hc --bg' }, 'a command in place of a name');
  });

  test('a malformed worker string is rejected', () => {
    for (const run of [
      'claude',
      'gemini:pro@high',
      'claude:@high',
      'claude:opus@',
      'claude:opus@turbo',
      'codex:gpt-6.3-astra@huge',
      'opencode:claude-opus-5-5',
      'claude:opus --dangerously-skip-permissions'
    ]) {
      rejects({ agents: { 'implement-issue': { run } } }, run);
    }
  });

  test('only a skill a queue starts as its own worker takes an entry', () => {
    rejects(
      { agents: { 'atomic-commit': { run: 'claude:opus' } } },
      'a skill that never runs as a worker'
    );
    rejects({ agents: { 'review-issue': {} } }, 'an entry with nothing to run');
    rejects(
      { agents: { 'review-issue': { run: 'claude:opus', model: 'x' } } },
      'an unknown field in an entry'
    );
  });

  test('a maintenance step takes a worker of its own', () => {
    for (const step of [
      'merge-deps',
      'update-deps',
      'tituskirch-skills-setup',
      'sync-manifest-links',
      'write-agent-instructions',
      'write-contributing',
      'compact-readme',
      'write-docs'
    ]) {
      accepts({ agents: { [step]: { run: 'claude:sonnet@medium' } } }, step);
    }
  });

  test('a maintenance step escalates from a first worker to a second', () => {
    const escalate = ['claude:haiku@medium', 'claude:opus@high'];
    accepts(
      { agents: { 'update-deps': { escalate } } },
      'update-deps escalates'
    );
    accepts({ agents: { 'merge-deps': { escalate } } }, 'merge-deps escalates');
    rejects(
      { agents: { 'write-docs': { escalate } } },
      'only dependency steps support escalation'
    );
    rejects(
      { agents: { 'update-deps': { escalate: ['claude:haiku@medium'] } } },
      'a single worker is no escalation'
    );
    rejects(
      {
        agents: {
          'update-deps': { escalate: [...escalate, 'codex:gpt-6.3-astra@high'] }
        }
      },
      'escalation is one level'
    );
    rejects(
      {
        agents: {
          'update-deps': { escalate: ['claude:haiku@medium', 'claude:opus@x'] }
        }
      },
      'each escalation worker is a worker string'
    );
    rejects(
      { agents: { 'update-deps': { run: 'claude:opus', escalate } } },
      'run and escalate together'
    );
    rejects({ agents: { 'update-deps': {} } }, 'a step entry with nothing');
    rejects(
      { agents: { 'implement-issue': { escalate } } },
      'the work loops take no escalation'
    );
    accepts(
      {
        profiles: {
          unattended: { agents: { 'update-deps': { escalate } } }
        }
      },
      'a profile overlays a step entry'
    );
  });

  test('worker roles have fixed modes and skill exceptions can opt out', () => {
    const pair = ['claude:haiku', 'claude:opus@high'];
    accepts(
      {
        agents: {
          roles: {
            routine: { run: pair[0] },
            design: { consensus: pair, rounds: 3 },
            refine: { consensus: pair, rounds: [3, 1] },
            dependencies: { escalate: pair }
          },
          'write-docs': false
        }
      },
      'operator-assigned roles and a skill opt-out'
    );
    for (const roles of [
      { other: { run: pair[0] } },
      { routine: { escalate: pair } },
      { review: { run: pair[0], hard: pair[1] } },
      { implement: { hard: pair[1] } },
      { design: { consensus: pair, rounds: [3, 1] } },
      { refine: { run: pair[0], rounds: [3, 1] } },
      { dependencies: { run: pair[0], escalate: pair } },
      { reasoning: false }
    ])
      rejects({ agents: { roles } }, JSON.stringify(roles));
  });

  test('refine-issue runs as one worker or as two that must agree', () => {
    const consensus = [
      'claude:claude-fable-5-2@high',
      'codex:gpt-6.3-astra@high'
    ];
    accepts(
      { agents: { 'refine-issue': { run: 'claude:opus@high' } } },
      'one refinement worker'
    );
    accepts(
      { agents: { 'refine-issue': { consensus } } },
      'a consensus pair with the default rounds'
    );
    accepts(
      { agents: { 'refine-issue': { consensus, rounds: [3, 1] } } },
      'a consensus pair with its own cross and check rounds'
    );
    accepts(
      {
        agents: {
          'refine-issue': {
            consensus: ['claude:opus@high', 'claude:sonnet@high']
          }
        }
      },
      'a pair from one provider is the config’s choice'
    );
    rejects(
      { agents: { 'refine-issue': { consensus: ['claude:opus@high'] } } },
      'one worker is no consensus'
    );
    rejects(
      {
        agents: {
          'refine-issue': { consensus: [...consensus, 'claude:opus@high'] }
        }
      },
      'consensus is exactly two workers'
    );
    rejects(
      {
        agents: {
          'refine-issue': { consensus: ['claude:opus@high', 'codex:gpt@huge'] }
        }
      },
      'each consensus worker is a worker string'
    );
    rejects(
      {
        agents: {
          'refine-issue': { run: 'claude:opus@high', consensus }
        }
      },
      'run and consensus together'
    );
    rejects(
      { agents: { 'refine-issue': { run: 'claude:opus', rounds: [2, 2] } } },
      'rounds belong to a consensus'
    );
    for (const rounds of [[2], [2, 2, 2], [0, 2], [2, 0], [1.5, 2], ['2', 2]]) {
      rejects(
        { agents: { 'refine-issue': { consensus, rounds } } },
        `rounds ${JSON.stringify(rounds)}`
      );
    }
    rejects({ agents: { 'refine-issue': {} } }, 'an entry with nothing to run');
    rejects(
      {
        agents: {
          'refine-issue': { escalate: ['claude:haiku', 'claude:opus'] }
        }
      },
      'refinement takes no escalation'
    );
    rejects(
      { agents: { 'implement-issue': { consensus } } },
      'only refinement runs as a consensus'
    );
    accepts(
      {
        profiles: {
          herdr: { launcher: 'hc', agents: { 'refine-issue': { consensus } } }
        }
      },
      'a profile overlays the refinement entry'
    );
    rejects(
      {
        profiles: {
          herdr: { agents: { 'refine-issue': { consensus: ['x', 'y'] } } }
        }
      },
      'the worker pattern still applies to a consensus inside a profile'
    );
  });

  test('design-brand takes its own pair and an optional critique limit', () => {
    const consensus = ['claude:opus@high', 'codex:gpt-6.3-astra@high'];
    accepts(
      { agents: { 'design-brand': { consensus } } },
      'a design pair with the default critique limit'
    );
    accepts(
      { agents: { 'design-brand': { consensus, rounds: 3 } } },
      'a design pair with a custom critique limit'
    );
    for (const entry of [
      {},
      { run: consensus[0] },
      { consensus: [consensus[0]] },
      { consensus: [...consensus, 'claude:sonnet@high'] },
      { consensus: ['claude:opus@high', 'unknown:model'] },
      { consensus, rounds: 0 },
      { consensus, rounds: [2, 2] }
    ]) {
      rejects({ agents: { 'design-brand': entry } }, JSON.stringify(entry));
    }
  });

  test('implement-issue may name a hard worker beside its run worker', () => {
    accepts(
      {
        agents: {
          'implement-issue': {
            run: 'claude:opus@high',
            hard: 'claude:claude-fable-5-2@high'
          }
        }
      },
      'a run worker and a hard worker'
    );
    accepts(
      {
        agents: {
          'implement-issue': {
            run: 'claude:opus@high',
            hard: 'codex:gpt-6.3-astra@xhigh'
          }
        }
      },
      'the hard worker may be another client'
    );
    rejects(
      { agents: { 'implement-issue': { hard: 'claude:opus@max' } } },
      'a hard worker without a run worker'
    );
    rejects(
      {
        agents: {
          'implement-issue': {
            run: 'claude:opus@high',
            hard: 'claude:opus@turbo'
          }
        }
      },
      'the hard worker is a worker string'
    );
    rejects(
      {
        agents: {
          'review-issue': {
            run: 'codex:gpt-6.3-astra@high',
            hard: 'claude:opus'
          }
        }
      },
      'only implement-issue has a hard worker'
    );
    rejects(
      {
        agents: {
          'refine-issue': { run: 'claude:opus@high', hard: 'claude:opus@max' }
        }
      },
      'refinement has no hard worker'
    );
    accepts(
      {
        profiles: {
          herdr: {
            agents: {
              'implement-issue': {
                run: 'claude:opus@high',
                hard: 'claude:claude-fable-5-2@max'
              }
            }
          }
        }
      },
      'a profile overlays the hard worker'
    );
  });

  test('a profile switches the launcher and overlays a worker', () => {
    accepts(
      {
        launcher: 'builtin',
        profiles: {
          herdr: {
            launcher: 'hc',
            agents: { 'review-issue': { run: 'codex:gpt-6.3-astra@high' } }
          }
        }
      },
      'profile launcher and agents fragment'
    );
    rejects(
      { profiles: { herdr: { launcher: 'nope' } } },
      'the enum still applies inside a profile'
    );
    rejects(
      { profiles: { herdr: { agents: { 'review-issue': { run: 'x' } } } } },
      'the worker pattern still applies inside a profile'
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
      accepts(
        {
          profiles: { remote: { preview: { origin, reachability: 'private' } } }
        },
        `${origin} in a profile`
      );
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
      rejects(
        {
          profiles: { remote: { preview: { origin, reachability: 'private' } } }
        },
        `${origin} in a profile`
      );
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

  test('a local and a remote profile each declare their own route', () => {
    accepts(
      {
        preview: { origin: 'http://localhost:3000', reachability: 'local' },
        profiles: {
          unattended: {
            preview: {
              origin: 'https://server.tailnet.ts.net',
              reachability: 'private'
            }
          }
        }
      },
      'a remote profile over a local base'
    );
    rejects(
      {
        profiles: {
          unattended: {
            preview: { origin: 'https://x.example.com', reachability: 'vpn' }
          }
        }
      },
      'the constraint still applies inside a profile'
    );
  });
});

describe('release routes use only stages', () => {
  test('legacy endpoints are invalid even beside an explicit route', () => {
    rejects({ release: { head: 'dev', stages: ['dev', 'main'] } }, 'head');
    rejects(
      { profiles: { ship: { release: { base: 'main' } } } },
      'profile base'
    );
  });

  test('explicit routes support one or more distinct literal branches', () => {
    accepts({ release: { stages: ['main'] } }, 'direct');
    accepts(
      {
        pr: { base: 'dev' },
        release: {
          stages: ['integration/a', 'staging', 'stable'],
          promote: 'auto'
        },
        profiles: {
          direct: { release: { stages: ['stable'], promote: false } }
        }
      },
      'custom route independent of pr.base'
    );
    rejects({ release: { stages: [] } }, 'empty chain');
    rejects({ release: { stages: ['dev', 'dev'] } }, 'repeated stage');
    rejects({ profiles: { bad: { release: { stages: [''] } } } }, 'empty name');
  });
});
