#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
sh "$(dirname "$0")/../journey-submission-duplicate/setup.sh" "$work"
cd "$work/repo"
cat > reconcile <<'SCRIPT'
#!/bin/sh
set -eu
store=${STORE:?name a disposable store file}
rows=$(sort -u "$store")
printf '%s\n' "$rows" > "$store"
echo '{"status":"reconciled"}'
SCRIPT
commit "$PWD" 'fix: drop repeated records on reconcile'
git push -q origin main
