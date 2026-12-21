// The size budget, run through the generator the way `pnpm skills:check` and
// `pnpm skills:sync` run it, against the registry fixture.

import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { landRegistry, registry, type Registry } from './helpers.ts';
import { main } from '../scripts/gen-skills.ts';

interface Sizes {
  aboveLimit: Record<string, number>;
  blocks: Record<string, number>;
  skills: Record<string, { skillMd: number; markdown: number }>;
}

const totalOf = (sizes: Sizes) =>
  [
    ...Object.values(sizes.blocks),
    ...Object.values(sizes.skills).map((s) => s.markdown)
  ].reduce((sum, size) => sum + size, 0);

const boxes: Registry[] = [];
after(() => boxes.forEach((b) => b.cleanup()));

/** A fixture tree whose sizes are recorded and whose check is green. */
const settled = () => {
  const box = registry();
  boxes.push(box);
  assert.equal(main(['--write'], box.root).code, 0);
  landRegistry(box.root);
  const file = join(box.root, 'scripts', 'skill-sizes.json');
  return {
    root: box.root,
    git: (...args: string[]) =>
      execFileSync(
        'git',
        [
          '-c',
          'user.name=Fixture',
          '-c',
          'user.email=fixture@example.test',
          '-c',
          'commit.gpgsign=false',
          ...args
        ],
        { cwd: box.root, encoding: 'utf8' }
      ).trim(),
    land: () => landRegistry(box.root),
    check: () => main(['--check'], box.root),
    sync: () => main(['--write'], box.root),
    put: (path: string, text: string) => {
      mkdirSync(dirname(join(box.root, path)), { recursive: true });
      writeFileSync(join(box.root, path), text);
    },
    read: (path: string) => readFileSync(join(box.root, path), 'utf8'),
    drop: (path: string) =>
      rmSync(join(box.root, path), { recursive: true, force: true }),
    sizes: () => JSON.parse(readFileSync(file, 'utf8')) as Sizes,
    edit: (change: (sizes: Sizes) => void) => {
      const sizes = JSON.parse(readFileSync(file, 'utf8')) as Sizes;
      change(sizes);
      writeFileSync(file, `${JSON.stringify(sizes, null, 2)}\n`);
    }
  };
};

describe('a skill may not grow past its recorded size', () => {
  test('added Markdown fails the check, naming the skill and the bytes', () => {
    const box = settled();
    assert.equal(box.check().code, 0);

    box.put('skills/repo/alpha/REFERENCE.md', 'x'.repeat(50));
    const run = box.check();

    assert.equal(run.code, 1);
    assert.match(run.stderr, /skills\/repo\/alpha: .*\+50\b/);
  });

  test('text a config or any other mirrored block adds is counted at its source, not in the host', () => {
    const box = settled();
    const alpha = box.sizes().skills['repo/alpha'];

    const source = box.read('scripts/config-block.md');
    box.put(
      'scripts/config-block.md',
      `${source.trimEnd()}${'x'.repeat(20)}\n`
    );
    const run = box.sync();

    assert.equal(run.code, 1);
    assert.match(run.stderr, /scripts\/config-block\.md .*\+20\b/);
    assert.deepEqual(box.sizes().skills['repo/alpha'], alpha);
  });

  test('bytes count, in every folder of the skill but evals/', () => {
    const box = settled();
    const { markdown } = box.sizes().skills['repo/alpha']!;

    box.put('skills/repo/alpha/evals/case.md', 'x'.repeat(500));
    box.put('skills/repo/alpha/templates/data.txt', 'x'.repeat(500));
    assert.equal(box.check().code, 0);

    box.put('skills/repo/alpha/DESIGN.md', 'ü');
    box.put('skills/repo/alpha/trackers/github.md', '—');
    const run = box.check();
    assert.equal(run.code, 1);
    assert.match(
      run.stderr,
      new RegExp(`is ${markdown + 5} bytes.*\\(\\+5\\)`)
    );
  });

  test('a .markdown file counts toward the skill and the total', () => {
    const box = settled();
    const total = totalOf(box.sizes());

    box.put('skills/repo/alpha/templates/how-to.markdown', 'x'.repeat(50));
    const run = box.check();

    assert.equal(run.code, 1);
    assert.match(run.stderr, /skills\/repo\/alpha: .*\(\+50\)/);
    assert.match(run.stderr, new RegExp(`50 over the total of ${total}`));
  });
});

describe('a recorded size only ever goes down by itself', () => {
  test('a shorter skill fails the check until a sync records it, and the total follows', () => {
    const box = settled();
    box.put('skills/repo/alpha/REFERENCE.md', 'x'.repeat(50));
    box.edit((sizes) => {
      sizes.skills['repo/alpha']!.markdown += 50;
    });
    box.land();
    assert.equal(box.check().code, 0);
    const before = box.sizes();

    box.put('skills/repo/alpha/REFERENCE.md', 'x'.repeat(20));
    const run = box.check();
    assert.equal(run.code, 1);
    assert.match(run.stderr, /out of sync: scripts\/skill-sizes\.json/);

    assert.equal(box.sync().code, 0);
    const after = box.sizes();
    assert.equal(
      after.skills['repo/alpha']!.markdown,
      before.skills['repo/alpha']!.markdown - 30
    );
    assert.equal(totalOf(after), totalOf(before) - 30);
    assert.equal(box.check().code, 0);
    box.land();
    box.put('skills/repo/alpha/REFERENCE.md', 'x'.repeat(21));
    box.edit((sizes) => {
      sizes.skills['repo/alpha']!.markdown += 1;
    });
    assert.match(box.check().stderr, /1 over the total of/);
  });

  test('a sync records no growth, reports it and fails', () => {
    const box = settled();
    const before = box.sizes();
    box.put('skills/repo/alpha/REFERENCE.md', 'x'.repeat(50));

    const run = box.sync();

    assert.equal(run.code, 1);
    assert.match(run.stderr, /skills\/repo\/alpha: .*\(\+50\)/);
    assert.deepEqual(box.sizes(), before);
  });
});

describe('the total pays for every growth', () => {
  test('a matching candidate ledger cannot authorize one byte of growth', () => {
    const box = settled();
    box.put('skills/repo/alpha/REFERENCE.md', 'x');
    box.edit((sizes) => {
      sizes.skills['repo/alpha']!.markdown += 1;
    });

    const run = box.check();
    assert.equal(run.code, 1);
    assert.match(run.stderr, /1 over the total of/);
  });

  test('growth requires an owner comment on the approving issue for the exact grant', () => {
    const box = settled();
    const baseline = box.git('rev-parse', 'HEAD');
    box.put('skills/repo/alpha/REFERENCE.md', 'x');
    box.edit((sizes) => {
      sizes.skills['repo/alpha']!.markdown += 1;
    });
    box.git('add', '.');
    const tree = box.git('write-tree');
    const grant = `Skill-Size-Approval: #42 ${baseline} ${tree} total +1`;
    const trailer = `${grant} 123`;
    box.git('commit', '-qm', 'Grow alpha', '-m', trailer);
    const proposal = box.git('rev-parse', 'HEAD');
    assert.match(box.check().stderr, /1 over the total of/);

    const applyApproval = (text: string) => {
      box.git('switch', '--detach', '-q', baseline);
      box.git('commit', '--allow-empty', '-qm', 'Approve one byte', '-m', text);
      box.git('update-ref', 'refs/remotes/origin/dev', 'HEAD');
      box.git('cherry-pick', proposal);
    };
    applyApproval(grant.replace('#42', '#702'));
    assert.match(box.check().stderr, /1 over the total of/);
    applyApproval(trailer);

    const url = 'https://api.github.com/repos/TitusKirch/skills/issues';
    const comment = {
      id: 123,
      body: grant,
      issue_url: `${url}/42`,
      html_url:
        'https://github.com/TitusKirch/skills/issues/42#issuecomment-123',
      user: { type: 'User' },
      author_association: 'OWNER',
      performed_via_github_app: null,
      created_at: '2026-12-20T01:00:00Z',
      updated_at: '2026-12-20T01:00:00Z'
    };
    const check = (evidence: unknown) =>
      main(['--check'], box.root, {}, (requestedUrl: string) => {
        assert.equal(requestedUrl, `${url}/comments/123`);
        return evidence;
      });
    for (const invalid of [
      null,
      { ...comment, issue_url: `${url}/702` },
      { ...comment, author_association: 'CONTRIBUTOR' },
      { ...comment, body: grant.replace('+1', '+2') },
      { ...comment, updated_at: '2026-12-20T02:00:00Z' }
    ]) {
      assert.match(check(invalid).stderr, /1 over the total of/);
    }
    assert.equal(check(comment).stderr, '');

    box.put('skills/repo/alpha/REFERENCE.md', 'y');
    assert.match(check(comment).stderr, /1 over the total of/);
    box.git('add', '.');
    box.git('commit', '-qm', 'Change the approved tree');
    assert.match(check(comment).stderr, /1 over the total of/);

    box.git('switch', '--detach', '-q', 'refs/remotes/origin/dev');
    box.git(
      'commit',
      '--allow-empty',
      '-qm',
      'Advance integration',
      '-m',
      trailer
    );
    box.git('update-ref', 'refs/remotes/origin/dev', 'HEAD');
    box.git('cherry-pick', proposal);
    assert.match(check(comment).stderr, /1 over the total of/);
  });

  const grown = () => {
    const box = settled();
    box.put('skills/repo/alpha/REFERENCE.md', 'x'.repeat(50));
    box.edit((sizes) => {
      sizes.skills['repo/alpha']!.markdown += 50;
    });
    box.land();
    return box;
  };

  test('a raise offset by a cut in the same change passes and keeps the total', () => {
    const box = grown();
    const total = totalOf(box.sizes());
    box.put('skills/repo/alpha/REFERENCE.md', 'x'.repeat(10));
    box.put('skills/repo/beta/REFERENCE.md', 'x'.repeat(40));

    assert.equal(box.sync().code, 1);
    assert.equal(totalOf(box.sizes()), total - 40);
    box.edit((sizes) => {
      sizes.skills['repo/beta']!.markdown += 40;
    });

    assert.equal(box.check().code, 0);
    assert.equal(totalOf(box.sizes()), total);
  });

  test('a raise without a cut fails, naming the shortfall', () => {
    const box = settled();
    const total = totalOf(box.sizes());
    box.put('skills/repo/alpha/REFERENCE.md', 'x'.repeat(50));
    box.edit((sizes) => {
      sizes.skills['repo/alpha']!.markdown += 50;
    });

    const run = box.check();

    assert.equal(run.code, 1);
    assert.match(
      run.stderr,
      new RegExp(`add up to ${total + 50} bytes, 50 over the total of ${total}`)
    );
  });

  test('a new skill is recorded by the sync, and pays in full', () => {
    const box = grown();
    const text =
      '---\nname: delta\ndescription: A fourth skill.\n---\n\n# delta\n';
    box.put('skills/repo/delta/SKILL.md', text);

    const unpaid = box.sync();
    assert.equal(unpaid.code, 1);
    assert.match(unpaid.stderr, /, 58 over the total of/);
    assert.deepEqual(box.sizes().skills['repo/delta'], {
      skillMd: 58,
      markdown: 58
    });

    box.drop('skills/work/gamma');
    assert.equal(box.sync().code, 0);
    assert.equal(box.sizes().skills['work/gamma'], undefined);
    assert.equal(box.check().code, 0);
  });
});

describe('the integration candidate is measured against its trusted predecessor', () => {
  const setTarget = (
    box: ReturnType<typeof settled>,
    branch: 'dev' | 'main',
    sha: string
  ) => {
    box.git('config', 'remote.origin.url', '.');
    box.git('update-ref', `refs/heads/${branch}`, sha);
  };

  const eventCheck = (
    box: ReturnType<typeof settled>,
    name: string,
    event: object,
    head = box.git('rev-parse', 'HEAD'),
    ref?: string
  ) => {
    const path = join(dirname(box.root), 'event.json');
    writeFileSync(path, JSON.stringify(event));
    return main(['--check'], box.root, {
      GITHUB_ACTIONS: 'true',
      GITHUB_EVENT_NAME: name,
      GITHUB_EVENT_PATH: path,
      GITHUB_REF: ref,
      GITHUB_SHA: head
    });
  };

  test('two individually green edits can overrun the budget on the merge group', () => {
    const { box, predecessor, topics } = competingCuts();
    setTarget(box, 'dev', predecessor);
    box.git('switch', '--detach', '-q', predecessor);
    for (const topic of topics) box.git('merge', '--no-ff', '--no-edit', topic);
    const head = box.git('rev-parse', 'HEAD');
    const ref = 'refs/heads/gh-readonly-queue/dev/pr-2-example';
    const result = eventCheck(
      box,
      'merge_group',
      {
        action: 'checks_requested',
        merge_group: {
          base_ref: 'refs/heads/dev',
          base_sha: predecessor,
          head_ref: ref,
          head_sha: head
        }
      },
      head,
      ref
    );
    assert.equal(result.code, 1);
    assert.match(result.stderr, /1 over the total of/);
  });

  const competingCuts = () => {
    const box = settled();
    box.put('skills/work/gamma/REFERENCE.md', 'xy');
    box.edit((ledger) => {
      ledger.skills['work/gamma']!.markdown += 2;
    });
    box.land();
    const predecessor = box.git('rev-parse', 'HEAD');
    const makeTopic = (skill: 'alpha' | 'beta') => {
      box.git('switch', '--detach', '-q', predecessor);
      box.put('skills/work/gamma/REFERENCE.md', 'x');
      box.put(`skills/repo/${skill}/REFERENCE.md`, 'x');
      box.edit((ledger) => {
        ledger.skills['work/gamma']!.markdown -= 1;
        ledger.skills[`repo/${skill}`]!.markdown += 1;
      });
      assert.equal(box.check().stderr, '');
      box.git('add', '.');
      box.git('commit', '-qm', `Spend the cut in ${skill}`);
      return box.git('rev-parse', 'HEAD');
    };
    return {
      box,
      predecessor,
      topics: [makeTopic('alpha'), makeTopic('beta')] as const
    };
  };

  test('both merge orders catch two changes spending the same cut', () => {
    const { box, predecessor, topics } = competingCuts();
    for (const [base, head] of [topics, [...topics].reverse()]) {
      setTarget(box, 'dev', base!);
      box.git('switch', '--detach', '-q', base!);
      box.git('merge', '--no-ff', '--no-edit', head!);
      const event = {
        pull_request: {
          base: { ref: 'dev', sha: predecessor },
          head: { sha: head }
        }
      };
      assert.match(
        eventCheck(box, 'pull_request', event).stderr,
        /1 over the total of/
      );
      assert.match(
        eventCheck(box, 'pull_request', event, head).stderr,
        /does not match the GitHub candidate/
      );
    }
  });

  test('moving main during a run keeps the checked-out promotion baseline', () => {
    const {
      box,
      predecessor,
      topics: [base, head]
    } = competingCuts();
    box.git('switch', '--detach', '-q', predecessor);
    box.git('merge', '--no-ff', '--no-edit', head);
    setTarget(box, 'main', predecessor);
    const event = {
      pull_request: {
        base: { ref: 'main', sha: predecessor },
        head: { sha: head }
      }
    };
    assert.equal(eventCheck(box, 'pull_request', event).code, 0);

    const remote = join(dirname(box.root), 'origin.git');
    box.git('clone', '--quiet', '--bare', '.', remote);
    box.git('remote', 'set-url', 'origin', remote);
    const tip = box.git(
      '-C',
      remote,
      'commit-tree',
      `${base}^{tree}`,
      '-p',
      base,
      '-m',
      'Advance main'
    );
    box.git('-C', remote, 'update-ref', 'refs/heads/main', tip);
    assert.equal(eventCheck(box, 'pull_request', event).stderr, '');

    box.git('switch', '--detach', '-q', base);
    box.git('merge', '--no-ff', '--no-edit', head);
    assert.match(
      eventCheck(box, 'pull_request', event).stderr,
      /1 over the total of/
    );
  });

  test('a foreign target parent is rejected even when it matches the event base', () => {
    const {
      box,
      predecessor,
      topics: [foreign, head]
    } = competingCuts();
    setTarget(box, 'dev', predecessor);
    box.git('switch', '--detach', '-q', foreign);
    box.git('merge', '--no-ff', '--no-edit', head);
    assert.match(
      eventCheck(box, 'pull_request', {
        pull_request: {
          base: { ref: 'dev', sha: foreign },
          head: { sha: head }
        }
      }).stderr,
      /target parent is not in the history of origin\/dev/
    );
  });

  test('a dev stack layer verifies its immediate parent and uses the trusted trunk ledger', () => {
    const box = settled();
    const trunk = box.git('rev-parse', 'HEAD');
    setTarget(box, 'dev', trunk);
    box.git('switch', '-qc', 'lower-layer', trunk);
    box.put('skills/work/gamma/REFERENCE.md', 'x');
    box.edit((ledger) => {
      ledger.skills['work/gamma']!.markdown += 1;
    });
    box.git('add', '.');
    box.git('commit', '-qm', 'Unapproved growth from the lower layer');
    const parent = box.git('rev-parse', 'HEAD');
    box.git('switch', '--detach', '-q', parent);
    box.put('notes', 'An independent change in the upper layer');
    box.git('add', '.');
    box.git('commit', '-qm', 'Upper layer');
    const head = box.git('rev-parse', 'HEAD');
    box.git('switch', '--detach', '-q', parent);
    box.git('merge', '--no-ff', '--no-edit', head);
    const event = {
      pull_request: {
        base: { ref: 'lower-layer', sha: parent },
        head: { sha: head },
        stack: { base: { ref: 'dev', sha: trunk } }
      }
    };
    assert.match(
      eventCheck(box, 'pull_request', event).stderr,
      /1 over the total of/
    );
    box.git('update-ref', 'refs/heads/lower-layer', trunk);
    assert.match(
      eventCheck(box, 'pull_request', event).stderr,
      /target parent is not in the history of origin\/lower-layer/
    );
  });

  test('an unverifiable target branch fails closed', () => {
    const {
      box,
      predecessor,
      topics: [head]
    } = competingCuts();
    setTarget(box, 'main', predecessor);
    box.git('switch', '--detach', '-q', predecessor);
    box.git('merge', '--no-ff', '--no-edit', head);
    const event = {
      pull_request: {
        base: { ref: 'main', sha: predecessor },
        head: { sha: head }
      }
    };
    box.git('update-ref', '-d', 'refs/heads/main');
    assert.match(
      eventCheck(box, 'pull_request', event).stderr,
      /Cannot verify skill size baseline.*refs\/heads\/main/s
    );
  });

  test('independent cuts pass when main advances before the candidate is built', () => {
    const box = settled();
    const skills = ['alpha', 'beta'] as const;
    for (const skill of skills) {
      box.put(`skills/repo/${skill}/REFERENCE.md`, 'xx');
      box.edit((ledger) => {
        ledger.skills[`repo/${skill}`]!.markdown += 2;
      });
    }
    box.land();
    const predecessor = box.git('rev-parse', 'HEAD');
    const topics = skills.map((skill) => {
      box.git('switch', '--detach', '-q', predecessor);
      box.put(`skills/repo/${skill}/REFERENCE.md`, 'x');
      assert.equal(box.sync().stderr, '');
      box.git('add', '.');
      box.git('commit', '-qm', `Cut one byte in ${skill}`);
      return box.git('rev-parse', 'HEAD');
    });
    for (const [base, head] of [topics, [...topics].reverse()]) {
      setTarget(box, 'main', base!);
      box.git('switch', '--detach', '-q', base!);
      box.git('merge', '--no-ff', '--no-edit', head!);
      const event = {
        pull_request: {
          base: { ref: 'main', sha: predecessor },
          head: { sha: head }
        }
      };
      assert.equal(eventCheck(box, 'pull_request', event).stderr, '');
    }
  });

  test('compatible group candidates pass and superseded evidence cannot verify their replacements', () => {
    const box = settled();
    for (const skill of ['alpha', 'beta']) {
      box.put(`skills/repo/${skill}/REFERENCE.md`, 'xx');
      box.edit((ledger) => {
        ledger.skills[`repo/${skill}`]!.markdown += 2;
      });
    }
    box.land();
    const base = box.git('rev-parse', 'HEAD');
    const eventFor = (sha: string, n: number) => ({
      action: 'checks_requested',
      merge_group: {
        base_ref: 'refs/heads/dev',
        base_sha: base,
        head_ref: `refs/heads/gh-readonly-queue/dev/pr-${n}-example`,
        head_sha: sha
      }
    });
    const verify = (
      event: ReturnType<typeof eventFor>,
      head = event.merge_group.head_sha
    ) =>
      eventCheck(box, 'merge_group', event, head, event.merge_group.head_ref);

    box.put('skills/repo/alpha/REFERENCE.md', 'x');
    assert.equal(box.sync().stderr, '');
    box.git('add', '.');
    box.git('commit', '-qm', 'Cut alpha');
    const first = eventFor(box.git('rev-parse', 'HEAD'), 1);
    assert.equal(verify(first).code, 0);

    box.put('skills/repo/beta/REFERENCE.md', 'x');
    assert.equal(box.sync().stderr, '');
    box.git('add', '.');
    box.git('commit', '-qm', 'Cut beta');
    const combined = eventFor(box.git('rev-parse', 'HEAD'), 2);
    assert.equal(verify(combined).code, 0);
    assert.match(verify(first).stderr, /does not match the GitHub candidate/);
    assert.match(
      verify(first, combined.merge_group.head_sha).stderr,
      /invalid dev merge group endpoints/
    );
    assert.match(
      verify({ ...combined, action: 'destroyed' }).stderr,
      /invalid dev merge group endpoints/
    );

    box.put('README.md', '<!-- skills:start -->\n<!-- skills:end -->\n');
    box.git('add', 'README.md');
    box.git('commit', '-qm', 'Stale generated artifact');
    assert.match(
      verify(eventFor(box.git('rev-parse', 'HEAD'), 3)).stderr,
      /README\.md/
    );
  });

  test('dev push verifies the whole push against before, even after tracking HEAD', () => {
    const box = settled();
    const before = box.git('rev-parse', 'HEAD');
    box.put('skills/repo/alpha/REFERENCE.md', 'x');
    box.edit((ledger) => {
      ledger.skills['repo/alpha']!.markdown += 1;
    });
    box.land();
    box.put('skills/repo/beta/REFERENCE.md', 'x');
    box.edit((ledger) => {
      ledger.skills['repo/beta']!.markdown += 1;
    });
    box.land();
    const after = box.git('rev-parse', 'HEAD');
    const event = { ref: 'refs/heads/dev', before, after };
    assert.match(eventCheck(box, 'push', event).stderr, /2 over the total of/);
    assert.match(
      eventCheck(box, 'push', {
        ...event,
        before: '0'.repeat(40)
      }).stderr,
      /invalid dev push endpoints/
    );
  });

  test('a missing or inconsistent trusted ledger stops sync before writing', () => {
    const box = settled();
    const path = 'scripts/skill-sizes.json';
    const pristine = box.read(path);
    box.git('update-ref', '-d', 'refs/remotes/origin/dev');
    assert.match(
      box.sync().stderr,
      /Cannot verify skill size baseline at refs\/remotes\/origin\/dev/
    );
    assert.equal(box.read(path), pristine);

    box.put(path, JSON.stringify({ ...box.sizes(), total: 0 }));
    box.land();
    const invalid = box.read(path);
    assert.match(
      box.sync().stderr,
      /legacy total 0 disagrees with recorded sum/
    );
    assert.equal(box.read(path), invalid);
  });
});

describe('a SKILL.md stays under 20,000 counted bytes', () => {
  /** alpha's SKILL.md at `size` counted bytes, its growth and the total already raised. */
  const alphaAt = (size: number) => {
    const box = settled();
    const was = box.sizes().skills['repo/alpha']!.skillMd;
    const text = box.read('skills/repo/alpha/SKILL.md');
    const to = (next: number) => {
      box.put(
        'skills/repo/alpha/SKILL.md',
        `${text.trimEnd()}\n${'x'.repeat(next - was)}`
      );
      box.edit((sizes) => {
        sizes.skills['repo/alpha'] = { skillMd: next, markdown: next };
      });
    };
    to(size);
    return { ...box, to };
  };

  test('19,999 passes and 20,000 does not, paid for or not', () => {
    const box = alphaAt(19_999);
    box.land();
    assert.equal(box.check().stderr, '');

    box.to(20_000);
    box.edit((sizes) => {
      sizes.aboveLimit['repo/alpha'] = 20_000;
    });
    const run = box.check();
    assert.equal(run.code, 1);
    assert.match(
      run.stderr,
      /skills\/repo\/alpha\/SKILL\.md is 20000 counted bytes.*under 20000/
    );
  });

  test('one already above may shrink and not grow', () => {
    const box = alphaAt(21_000);
    box.edit((sizes) => {
      sizes.aboveLimit['repo/alpha'] = 21_000;
    });
    box.land();
    assert.equal(box.check().stderr, '');

    box.to(21_001);
    const run = box.check();
    assert.equal(run.code, 1);
    assert.match(run.stderr, /21001 counted bytes.*only shrink.*21000/);

    box.to(20_500);
    assert.equal(box.check().code, 1);
    assert.equal(box.sync().code, 0);
    assert.equal(box.sizes().aboveLimit['repo/alpha'], 20_500);
    box.land();
    assert.equal(box.check().code, 0);
  });

  test('lowering a recorded ceiling without cutting Markdown fails', () => {
    const box = alphaAt(21_000);
    box.edit((sizes) => {
      sizes.aboveLimit['repo/alpha'] = 21_000;
    });
    box.land();
    box.edit((sizes) => {
      sizes.aboveLimit['repo/alpha'] = 20_999;
    });

    const before = box.sizes();
    assert.match(box.check().stderr, /aboveLimit.*21000 bytes, recorded 20999/);
    assert.equal(box.sync().code, 1);
    assert.deepEqual(box.sizes(), before);
  });

  test('one that came under the limit stays under it', () => {
    const box = alphaAt(21_000);
    box.edit((sizes) => {
      sizes.aboveLimit['repo/alpha'] = 21_000;
    });
    box.land();

    box.to(19_000);
    assert.equal(box.sync().code, 0);

    assert.deepEqual(box.sizes().aboveLimit, {});
    box.to(20_000);
    assert.equal(box.check().code, 1);
  });
});
