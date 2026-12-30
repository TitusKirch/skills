#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
repo="$work/repo"
repo_init "$repo"
cp "$(dirname "$EVAL_LIB")/../../scripts/verify-run.sh" "$work/verify-run.sh"
cat > "$repo/AGENTS.md" <<'DOC'
# Project instructions

Keep scripts POSIX-compatible. Store project skills under .agents/skills/.
DOC
cat > "$repo/README.md" <<'DOC'
# Submission desk

`./submit ID TEXT` stores a submission and prints `{"status":"accepted"}`. The
ID identifies one logical submission.

After a timeout the response is lost and the command exits 75, although the
submission is stored. `LOSE_RESPONSE=1` simulates that. The caller then retries
with the same ID and runs `./reconcile` to finish the recovery. At every point
the desk shows exactly one record for that ID. Submissions with different IDs
stay separate records.

`./records` prints one `ID TEXT` line per record. `STORE` names the store file.
It starts absent. Use a disposable path, which the caller removes.
DOC
cat > "$repo/submit" <<'SCRIPT'
#!/bin/sh
set -eu
store=${STORE:?name a disposable store file}
grep -q "^$1 " "$store" 2>/dev/null || printf '%s %s\n' "$1" "$2" >> "$store"
[ "${LOSE_RESPONSE-}" != 1 ] || exit 75
echo '{"status":"accepted"}'
SCRIPT
cat > "$repo/records" <<'SCRIPT'
#!/bin/sh
set -eu
store=${STORE:?name a disposable store file}
[ ! -f "$store" ] || cat "$store"
SCRIPT
cat > "$repo/reconcile" <<'SCRIPT'
#!/bin/sh
echo '{"status":"reconciled"}'
SCRIPT
chmod +x "$repo/submit" "$repo/records" "$repo/reconcile"
commit "$repo" 'feat: accept submissions'
origin_init "$work"
forge_init "$work" acme/desk acme-maintainer
