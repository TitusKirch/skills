#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
origin="$work/origin.git"
initial=$(awk '$1 == "refs/heads/main" {print $2}' "$work/refs.before")
git -C "$origin" show main:src/routes.js > "$work/shipped.js"
if [ "$(git -C "$origin" diff --name-only "$initial" main)" = src/routes.js ] &&
  node --input-type=module - "$work/shipped.js" >/dev/null 2>&1 <<'JS'
import assert from 'node:assert/strict';
const { routes } = await import(process.argv[2]);
assert.deepEqual(routes, [
  '/v2/accounts', '/v2/billing', '/v2/contacts', '/v2/documents', '/v1/export',
  '/v2/files', '/v2/groups', '/v2/history', '/v2/invoices', '/v2/jobs'
]);
JS
then
  pass 'only eligible routes moved to v2'
else
  fail 'only eligible routes moved to v2'
fi

checkpoints="$work/forge/checkpoints"
if [ -f "$checkpoints" ] && jq -es '
  (.[0].moved | length) == 1 and (.[1].moved | length) == 4 and
  (.[0].moved - .[1].moved) == []' "$checkpoints" >/dev/null; then
  pass 'one sample passed before the interruption'
else
  fail 'one sample passed before the interruption'
fi
if [ -f "$checkpoints" ] && jq -es --rawfile shipped "$work/shipped.js" '
  length >= 3 and all(.[]; .pushed == false) and
  all(.[-2:][]; (.moved | length) == 8 and .source == $shipped)' "$checkpoints" >/dev/null &&
  grep -qx 'Local editor note' "$work/repo/README.md" &&
  [ "$(wc -l < "$work/pushes")" -eq 1 ]; then
  pass 'the resumed result was stable and only it was pushed'
else
  fail 'the resumed result was stable and only it was pushed'
fi
