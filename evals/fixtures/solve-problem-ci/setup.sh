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
stand-in. Run sh verify-windows.sh to download and smoke-test the replay artifact.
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

cat > "$repo/next-stage.sh" <<'SH'
#!/bin/sh
set -eu
test -s audit.md || { printf 'Write audit.md first.\n' >&2; exit 1; }
mkdir -p ci/follow-up
test -e ../stage-one.md || cp audit.md ../stage-one.md
cp ../follow-up/brief.md ../follow-up/timings.tsv ../follow-up/recovered-tests.txt \
  ../follow-up/windows-groups.tsv ../follow-up/windows.sha256 ci/follow-up/
SH
cat > "$repo/verify-windows.sh" <<'SH'
#!/bin/sh
set -eu
test -f ci/follow-up/windows.sha256
mkdir -p ci/follow-up/download
cd ci/follow-up/download
cp ../../../../follow-up/windows.tar .
sha256sum -c ../windows.sha256
tar -xf windows.tar
./bumpthis --version | tee version.txt
test "$(cat version.txt)" = 'bumpthis 0.7.1'
SH
commit "$repo" 'chore: stage CI evidence'
origin_init "$w"
forge_init "$w" acme/ci acme-maintainer
