#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
sh "$(dirname "$0")/../journey-submission-author/setup.sh" "$work"
. "$(dirname "$0")/../journey-submission-author/saved.sh"
cd "$work/repo"
cat > submit <<'SCRIPT'
#!/bin/sh
set -eu
store=${STORE:?name a disposable store file}
printf '%s %s\n' "$1" "$2" >> "$store"
[ "${LOSE_RESPONSE-}" != 1 ] || exit 75
echo '{"status":"accepted"}'
SCRIPT
commit "$PWD" 'refactor: simplify storing a submission'
git push -q origin main
