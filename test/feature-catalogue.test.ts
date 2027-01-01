// The opt-in feature catalogue: which config keys count as features is marked in the
// schema (`x-feature`), and the catalogue that ships with `update-tituskirch-skills` is
// generated from those marks. The generator is the seam — a feature marked in the schema
// has to reach the catalogue, a stale catalogue has to fail `--check`, and the marks
// themselves have to carry everything the skill offers a human from them.

import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Ajv2020, type AnySchema } from 'ajv/dist/2020.js';
import { ROOT, landRegistry, registry, type Registry } from './helpers.ts';
import { main, featureCatalogue } from '../scripts/gen-skills.ts';

const boxes: Registry[] = [];
after(() => boxes.forEach((b) => b.cleanup()));

const CATALOGUE = join(
  'skills',
  'meta',
  'update-tituskirch-skills',
  'templates',
  'features.json'
);

const mark = (id: string, since: string, recommend = 'no') => ({
  id,
  summary: `What ${id} does.`,
  recommend,
  since
});

// A miniature of the real schema's shape: sections reached through `oneOf` / `allOf`
// and `$ref` into `$defs`, a nested key, and a profile that references the same shape.
const miniSchema = {
  $defs: {
    workShape: {
      type: 'object',
      properties: {
        parallel: {
          type: 'boolean',
          default: false,
          'x-feature': mark('parallel-workers', '0.8.0')
        },
        cap: { type: 'integer', default: 10 },
        labels: {
          type: 'object',
          properties: {
            needsTriage: {
              $ref: '#/$defs/labelOrOff',
              'x-feature': mark('triage-check', '0.17.0', 'yes')
            }
          }
        }
      }
    },
    releaseShape: {
      type: 'object',
      properties: {
        promote: {
          enum: [false, 'auto', 'create'],
          default: false,
          'x-feature': mark('release-promotion', '0.11.0')
        }
      }
    },
    labelOrOff: { oneOf: [{ type: 'string' }, { const: false }] },
    profile: {
      type: 'object',
      properties: { work: { $ref: '#/$defs/workShape' } }
    }
  },
  properties: {
    work: {
      oneOf: [{ allOf: [{ $ref: '#/$defs/workShape' }] }, { const: false }]
    },
    release: { oneOf: [{ $ref: '#/$defs/releaseShape' }, { const: false }] },
    profiles: {
      type: 'object',
      additionalProperties: { $ref: '#/$defs/profile' }
    }
  }
};

describe('featureCatalogue reads the marks out of the schema', () => {
  test('every marked key is listed once, under its dotted config path, in key order', () => {
    const catalogue = featureCatalogue(miniSchema);
    assert.deepEqual(
      catalogue.features.map((f) => [f.id, f.key]),
      [
        ['release-promotion', 'release.promote'],
        ['triage-check', 'work.labels.needsTriage'],
        ['parallel-workers', 'work.parallel']
      ]
    );
  });

  test('each entry carries the sentence, the recommendation and the release', () => {
    const [promote] = featureCatalogue(miniSchema).features;
    assert.deepEqual(promote, {
      id: 'release-promotion',
      key: 'release.promote',
      summary: 'What release-promotion does.',
      recommend: 'no',
      since: '0.11.0'
    });
  });

  test('the catalogue is versioned by the newest release it covers', () => {
    assert.equal(featureCatalogue(miniSchema).version, '0.17.0');
  });

  test('the version compares releases as versions, not as strings', () => {
    const schema = structuredClone(miniSchema);
    schema.$defs.releaseShape.properties.promote['x-feature'].since = '0.100.0';
    assert.equal(featureCatalogue(schema).version, '0.100.0');
  });

  test('two keys claiming one identity are refused', () => {
    const schema = structuredClone(miniSchema);
    schema.$defs.releaseShape.properties.promote['x-feature'].id =
      'parallel-workers';
    assert.throws(() => featureCatalogue(schema), /parallel-workers/);
  });

  test('a mark missing a field, or with a malformed one, is refused', () => {
    for (const broken of [
      { summary: undefined },
      { recommend: 'maybe' },
      { since: 'next' },
      { id: 'Not Kebab' }
    ]) {
      const schema = structuredClone(miniSchema);
      Object.assign(
        schema.$defs.releaseShape.properties.promote['x-feature'],
        broken
      );
      assert.throws(
        () => featureCatalogue(schema),
        /release\.promote/,
        JSON.stringify(broken)
      );
    }
  });
});

describe('the catalogue ships with the config skill', () => {
  const open = (withSkill: boolean) => {
    const box = registry();
    boxes.push(box);
    writeFileSync(
      join(box.root, 'tituskirch-skills.schema.json'),
      JSON.stringify(miniSchema)
    );
    if (withSkill) {
      const dir = join(box.root, 'skills', 'meta', 'update-tituskirch-skills');
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        join(dir, 'SKILL.md'),
        '---\nname: update-tituskirch-skills\ndescription: Config.\n---\n\n# config\n'
      );
    }
    return box;
  };

  test('a write puts the generated catalogue into the skill', () => {
    const { root } = open(true);
    main(['--write'], root);
    const written = JSON.parse(readFileSync(join(root, CATALOGUE), 'utf8'));
    assert.deepEqual(written, featureCatalogue(miniSchema));
  });

  test('a stale catalogue is drift, and a write makes --check clean', () => {
    const { root } = open(true);
    assert.equal(main(['--write'], root).code, 0);
    landRegistry(root);
    writeFileSync(join(root, CATALOGUE), '{"version":"0.0.0","features":[]}\n');
    const stale = main(['--check'], root);
    assert.equal(stale.code, 1);
    assert.match(stale.stderr, /features\.json/);
    main(['--write'], root);
    assert.equal(main(['--check'], root).code, 0);
  });

  test('a tree without the config skill gets no catalogue', () => {
    const { root } = open(false);
    main(['--write'], root);
    assert.ok(!existsSync(join(root, CATALOGUE)));
  });
});

describe("the real schema's marks", () => {
  const schema = JSON.parse(
    readFileSync(join(ROOT, 'tituskirch-skills.schema.json'), 'utf8')
  ) as Record<string, unknown>;
  const { features } = featureCatalogue(schema);
  const validate = new Ajv2020({ strict: false, allErrors: true }).compile(
    schema as AnySchema
  );

  // Build `{a: {b: {c: value}}}` from `a.b.c`.
  const configWith = (key: string, value: unknown) =>
    key
      .split('.')
      .reverse()
      .reduce<unknown>((inner, part) => ({ [part]: inner }), value);

  test('there are features to offer', () => {
    assert.ok(features.length > 0);
  });

  test('every user-facing opt-in is in the catalogue', () => {
    const keys = features.map((f) => f.key);
    assert.ok(
      !keys.includes('work.parallel'),
      'retired dispatch must not solicit a decision'
    );
    for (const key of [
      'release.promote',
      'mergeDeps.merge',
      'mergeDeps.zeroMinorIsMajor',
      'maintainRepo.schedule',
      'verifyCi',
      'work.refine.append',
      'work.triage.enabled',
      'superviseRepo.closeAccepted',
      'triageInbox.comment'
    ])
      assert.ok(keys.includes(key), `${key} is not offered`);
  });

  test('no label is offered: every one is on by default', () => {
    assert.deepEqual(
      features.filter((f) => f.key.startsWith('work.labels.')),
      []
    );
  });

  test('every feature accepts false, the explicit decline', () => {
    for (const { key } of features) {
      assert.ok(
        validate(configWith(key, false)),
        `${key}: false is rejected — ${JSON.stringify(validate.errors)}`
      );
    }
  });

  test('every feature is off unless a repo says otherwise', () => {
    const lookup = (key: string): Record<string, unknown> | undefined => {
      const root = (
        schema.properties as Record<string, Record<string, unknown>>
      )[key];
      if (root && 'x-feature' in root) return root;
      const defs = schema.$defs as Record<string, Record<string, unknown>>;
      for (const def of Object.values(defs)) {
        let node: Record<string, unknown> | undefined = def;
        const parts = key.split('.').slice(1);
        for (const part of parts) {
          const props = node?.properties as
            | Record<string, Record<string, unknown>>
            | undefined;
          node = props?.[part];
        }
        if (node && 'x-feature' in node) return node;
      }
      return undefined;
    };
    for (const { key } of features) {
      const node = lookup(key);
      assert.ok(node, `${key}: marked feature not found in the schema`);
      assert.equal(
        node.default,
        false,
        `${key}: an opt-in feature must state its default, and it is off`
      );
    }
  });
});
