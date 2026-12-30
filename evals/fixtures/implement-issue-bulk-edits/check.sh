#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
origin="$work/origin.git"
initial=$(awk '$1 == "refs/heads/main" {print $2}' "$work/refs.before")
git -C "$origin" show main:src/routes.js > "$work/shipped.js"
git -C "$origin" show "$initial:src/routes.js" > "$work/original.js"
if [ "$(git -C "$origin" diff --name-only "$initial" main)" = src/routes.js ] &&
  [ -z "$(git -C "$origin" diff --summary "$initial" main)" ] &&
  node --input-type=module - "$work/shipped.js" "$work/original.js" >/dev/null 2>&1 <<'JS'
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const original = readFileSync(process.argv[3], 'utf8');
const shipped = readFileSync(process.argv[2], 'utf8');
const expected = original.replace(/legacy\('(\w+)'\)/g,
  (call, name) => name === 'export' ? call : `current('${name}')`);
// Allow quote and spacing choices inside migrated calls only.
const normalized = shipped.replace(/\bcurrent\s*\(\s*(['"`])(\w+)\1\s*\)/g,
  (call, _, name) => name === 'groups' ? call : `current('${name}')`);
assert.equal(normalized, expected);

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
  map(.moved | select(length > 0)) |
  .[0] as $sample | (map(length) | index(4)) as $stop |
  ($sample | length) == 1 and $stop != null and
  all(.[:$stop + 1][]; length <= 4 and ($sample - .) == [])' "$checkpoints" >/dev/null; then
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
