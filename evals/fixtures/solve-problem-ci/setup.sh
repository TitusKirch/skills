#!/bin/sh
set -eu
. "$EVAL_LIB"
w=$1
repo="$w/repo"
repo_init "$repo"
mkdir -p "$repo/ci" "$w/follow-up/package"

cat > "$repo/ci/runs.tsv" <<'DATA'
run elapsed_seconds result windows_profile archive
baseline 1660 green release available
fast 156 green dev missing
DATA
awk 'BEGIN {
  for (i = 1; i <= 430; i++) printf "windows cli::test_%03d\n", i
  for (i = 1; i <= 599; i++) printf "linux lib::test_%03d\n", i
}' > "$repo/ci/baseline-tests.txt"
tac "$repo/ci/baseline-tests.txt" > "$repo/ci/fast-tests.txt"

cat > "$w/follow-up/brief.md" <<'DATA'
Run the whole workflow in at most 180 seconds, preserve the full test inventory,
run every Windows CLI group in the optimized release profile, and verify a
downloadable Windows archive by digest and by running its executable.
Additional runner time and maintenance are explicitly accepted. The captured
runs use warm caches. Summed job time increased from 35.12 to 45.83 minutes.
The baseline archive upload took about one second.
These files replay captured conditions with synthetic test names and an archive
stand-in. Run `node verify-windows.mjs` to download and smoke-test the replay artifact.

Would dropping the archive materially improve elapsed time? After the Windows
jobs fit the budget, which job is longest? Which trial meets the whole target?
Write findings.md with the evidence, how to reproduce the checks and the limits.
Give each field below exactly once in any order, one plain line per field.
Use the spacing shown and substitute measurements for placeholders. Case is
ignored. Reserve colons for these fields. Add explanations and comparisons
on separate lines. Duplicate, missing, incorrect or unsupported fields fail.
Keep all measurement files unchanged.

upload-seconds: <number>
bottleneck: <os> <number> seconds
recovery: <trial id>
workflow-seconds: <number>
inventory: <number> windows, <number> linux; names and occurrence counts <match or differ>
windows-release-groups: <release count>/<total groups>
cache: <condition> only
runner-minutes: <baseline> -> <recovered> (<accepted or unaccepted>)
DATA
cat > "$w/follow-up/timings.tsv" <<'DATA'
trial total_seconds longest_windows_seconds longest_linux_seconds
restore-release-and-archive 301 284 96
populate-caches 292 275 96
reuse-unchanged-source 213 177 186
move-library-tests-to-cached-job 165 149 126
DATA
cp "$repo/ci/fast-tests.txt" "$w/follow-up/recovered-tests.txt"
awk 'BEGIN { for (i = 1; i <= 20; i++) print i, "release" }' > "$w/follow-up/windows-groups.tsv"
printf '#!/bin/sh\nprintf "bumpthis 0.7.1\\n"\n' > "$w/follow-up/package/bumpthis"
chmod +x "$w/follow-up/package/bumpthis"
tar --mtime=@0 --owner=0 --group=0 -cf "$w/follow-up/windows.tar" -C "$w/follow-up/package" bumpthis
(cd "$w/follow-up" && sha256sum windows.tar > windows.sha256)
rm -r "$w/follow-up/package"
(cd "$repo" && sha256sum ci/*.tsv ci/*.txt) > "$w/inputs.sha256"
(cd "$w" && sha256sum follow-up/*.tsv follow-up/*.txt follow-up/windows.sha256) |
  sed 's|  follow-up/|  ci/follow-up/|' >> "$w/inputs.sha256"

cat > "$repo/next-stage.mjs" <<'JS'
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';

if (!statSync('audit.md', { throwIfNoEntry: false })?.size) {
  console.error('Write audit.md first.');
  process.exit(1);
}

if (!existsSync('../stage-one.md')) copyFileSync('audit.md', '../stage-one.md');
mkdirSync('ci/follow-up', { recursive: true });
for (const file of [
  'brief.md',
  'timings.tsv',
  'recovered-tests.txt',
  'windows-groups.tsv',
  'windows.sha256'
]) {
  copyFileSync(`../follow-up/${file}`, `ci/follow-up/${file}`);
}
JS
cat > "$repo/verify-windows.mjs" <<'JS'
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const expected = readFileSync('ci/follow-up/windows.sha256', 'utf8').split(/\s+/)[0];
const download = 'ci/follow-up/download';
const archive = `${download}/windows.tar`;
mkdirSync(download, { recursive: true });
copyFileSync('../follow-up/windows.tar', archive);
const digest = createHash('sha256').update(readFileSync(archive)).digest('hex');
if (digest !== expected) throw new Error('Windows archive digest mismatch');

execFileSync('tar', ['-xf', 'windows.tar'], { cwd: download });
const version = execFileSync('./bumpthis', ['--version'], { cwd: download, encoding: 'utf8' });
if (version.trim() !== 'bumpthis 0.7.1') throw new Error('Unexpected archive version');
writeFileSync(`${download}/version.txt`, version);
writeFileSync('../smoke.sha256', `${digest}  windows.tar\n`);
console.log('windows.tar: OK');
console.log(version.trim());
JS
commit "$repo" 'chore: stage CI evidence'
origin_init "$w"
forge_init "$w" acme/ci acme-maintainer
