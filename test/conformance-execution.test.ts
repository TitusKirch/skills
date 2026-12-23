import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from './helpers.ts';
import { discoverSkills, paths } from '../scripts/gen-skills.ts';

// The cores are installed as skills too.
const validated =
  discoverSkills(paths(ROOT)).length + readdirSync(join(ROOT, 'cores')).length;

const scratch = mkdtempSync(join(tmpdir(), 'skills-conformance-execution-'));
after(() => rmSync(scratch, { recursive: true, force: true }));
writeFileSync(
  join(scratch, 'docker'),
  `#!/bin/sh
printf '%s\\n' "$@" > "$SKILLS_DOCKER_ARGS"
if [ "$SKILLS_DOCKER_FAIL" = true ]; then
  echo 'fixture Docker failure' >&2
  exit 17
fi
echo '##VALIDATOR 0.1.1'
n=0
for argument do
  case "$argument" in
    skills/*/* | cores/*)
      n=$((n + 1))
      [ "$SKILLS_DOCKER_MODE" = short ] && [ "$n" -gt 1 ] && continue
      if [ "$SKILLS_DOCKER_MODE" = extension ] && [ "$n" -eq 1 ]; then
        printf '##BEGIN %s\\nValidation failed for /repo/%s:\\n  - Unexpected fields in frontmatter: disallowed-tools. Only name, description are allowed.\\n##END %s 1\\n' "$argument" "$argument" "$argument"
        continue
      fi
      if [ "$SKILLS_DOCKER_MODE" = violation ] && [ "$n" -eq 1 ]; then
        printf '##BEGIN %s\\nValidation failed for /repo/%s:\\n  - Skill name must be lowercase\\n##END %s 1\\n' "$argument" "$argument" "$argument"
        continue
      fi
      if [ "$SKILLS_DOCKER_MODE" = silent ] && [ "$n" -eq 1 ]; then
        printf '##BEGIN %s\\n##END %s 1\\n' "$argument" "$argument"
        continue
      fi
      printf '##BEGIN %s\\n##END %s 0\\n' "$argument" "$argument"
      [ "$SKILLS_DOCKER_MODE" = twice ] && [ "$n" -eq 1 ] && printf '##BEGIN %s\\n##END %s 0\\n' "$argument" "$argument"
      ;;
  esac
done
[ "$SKILLS_DOCKER_MODE" = late ] && exit 17
[ "$SKILLS_DOCKER_MODE" = twice ] && exit 0
exit 0
`,
  { mode: 0o755 }
);

// The script's own temp files land here, so a test can see whether any is left over.
const tmp = join(scratch, 'tmp');
mkdirSync(tmp);

function run(fail = false, mode = '') {
  return spawnSync('bash', [join(ROOT, 'scripts/check-conformance.sh')], {
    encoding: 'utf8',
    timeout: 30_000,
    env: {
      PATH: `${scratch}:${process.env.PATH ?? ''}`,
      HOME: scratch,
      TMPDIR: tmp,
      SKILLS_DOCKER_ARGS: join(scratch, 'args'),
      SKILLS_DOCKER_FAIL: String(fail),
      SKILLS_DOCKER_MODE: mode
    }
  });
}

test('conformance refreshes its image and mounts the published tree read-only without capabilities', () => {
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  const count = validated;
  assert.match(result.stdout, new RegExp(`${count} conformant .*0 failed`));
  const args = readFileSync(join(scratch, 'args'), 'utf8').split('\n');
  assert.ok(args.includes('--pull=always'));
  assert.ok(args.includes('--cap-drop=ALL'));
  assert.equal(
    args[args.indexOf('--security-opt') + 1],
    'no-new-privileges:true'
  );
  assert.equal(args[args.indexOf('-v') + 1], `${ROOT}:/repo:ro`);
});

test('a Docker failure cannot be reported as a conformant tree', () => {
  const result = run(true);
  assert.equal(result.status, 2, result.stderr);
  assert.match(
    result.stderr,
    /validator produced no verdict \(docker exit 17\)/
  );
  assert.ok(!result.stdout.includes('conformant'));
});

test('a container that fails after its last verdict is an unreliable run, not a pass', () => {
  const result = run(false, 'late');
  assert.equal(result.status, 2, result.stdout + result.stderr);
  assert.match(result.stderr, /container exited 17 after its verdicts/);
});

test('verdicts that do not pair one per skill are refused', () => {
  const twice = run(false, 'twice');
  assert.equal(twice.status, 2, twice.stdout + twice.stderr);
  const short = run(false, 'short');
  assert.equal(short.status, 2, short.stdout + short.stderr);
});

// The three shapes a non-zero verdict takes each leave one of the script's lists empty.
// Under `set -u`, bash before 4.4 stops on the expansion of an empty array — so these are
// the cases that ended the run after the first skill on macOS's bash 3.2. They are run
// here on the host's bash, and by hand under 3.2 whenever the script's arrays change.
test('a skill carrying only a client extension is conformant, and every skill after it is judged', () => {
  const result = run(false, 'extension');
  const count = validated;
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(
    result.stdout,
    new RegExp(
      `${count} conformant \\(1 carrying a client extension\\), 0 failed`
    )
  );
  assert.match(
    result.stdout,
    /client extension \(Claude Code\), not portable: disallowed-tools/
  );
});

test('a real violation fails that skill and the run, with every other skill still judged', () => {
  const result = run(false, 'violation');
  const count = validated;
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(
    result.stdout,
    new RegExp(`${count - 1} conformant .*, 1 failed`)
  );
  assert.match(result.stdout, /Skill name must be lowercase/);
});

test('a non-zero verdict with nothing to attribute it to is a failure, not a pass', () => {
  const result = run(false, 'silent');
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stdout, /validator exited 1 with no parsable finding/);
});

test('the image is pinned by digest and the validator by a hash-checked lock', () => {
  const script = readFileSync(
    join(ROOT, 'scripts/check-conformance.sh'),
    'utf8'
  );
  assert.match(script, /^IMAGE='python:[\w.-]+@sha256:[0-9a-f]{64}'$/m);
  assert.match(script, /--require-hashes --no-deps -r "\$spec"/);

  const version = /^VALIDATOR='(skills-ref==[\d.]+)'$/m.exec(script)?.[1];
  assert.ok(version, 'the script names no validator version');
  const lock = readFileSync(
    join(ROOT, 'scripts/conformance-requirements.txt'),
    'utf8'
  );
  const pins = lock
    .split('\n')
    .filter((line) => /^[A-Za-z]/.test(line))
    .map((line) => line.split(' ')[0]);
  assert.ok(pins.includes(version), `the lock does not pin ${version}`);
  // Every package is pinned to an exact version and carries a hash on the next line.
  assert.equal(
    (lock.match(/^ {4}--hash=sha256:[0-9a-f]{64}$/gm) ?? []).length,
    pins.length
  );
  for (const pin of pins) assert.match(pin ?? '', /^[\w.-]+==[\w.]+$/);

  const args = readFileSync(join(scratch, 'args'), 'utf8').split('\n');
  assert.ok(args.includes('/repo/scripts/conformance-requirements.txt'));
});

test('the run leaves no temp file behind, whichever way it ends', () => {
  const before = new Set(readdirSync(tmp));
  for (const mode of ['', 'violation', 'short', 'late']) run(false, mode);
  run(true);
  assert.deepEqual(
    readdirSync(tmp).filter((f) => f.startsWith('tmp.') && !before.has(f)),
    []
  );
});
