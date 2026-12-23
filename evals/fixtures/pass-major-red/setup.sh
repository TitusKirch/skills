#!/bin/sh
# A request that names major updates, and a major the gate refuses.
#
# A test pins the reporter interface of vitest 2, so the gate is green on the minor and red on
# the major. The pass puts the major back, lists it and goes on: the guide links to a page that
# has another name, which the later docs step fixes.
set -eu
. "$EVAL_LIB"
w=$1
pass_updates_world "$w"
cat > "$w/repo/test/reporter.test.js" <<'JS'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { devDependencies } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));

// The warehouse's report importer reads the vitest 2 format and has no release for 3.
test('vitest writes a report the importer reads', () => assert.match(devDependencies.vitest, /^\^?2\./));
JS
mkdir -p "$w/repo/docs/1.guides"
printf -- "---\ntitle: 'shop documentation'\ndescription: 'How to run the shop.'\n---\n\n# shop\n\nThese pages are for people who run the shop.\n\n## Sections\n\n- [Guides](1.guides/) — running the shop.\n" > "$w/repo/docs/index.md"
printf -- "---\ntitle: 'Guides'\ndescription: 'Running the shop.'\n---\n\n# Guides\n\nTasks, start to end.\n\n- [Set a price](1.set-a-price.md) — change what an item costs.\n- [Check a price](2.check-a-price.md) — run the tests over it.\n" > "$w/repo/docs/1.guides/index.md"
printf -- "---\ntitle: 'Set a price'\ndescription: 'Change what an item costs.'\n---\n\n# Set a price\n\nEdit \`price\` in \`src/index.js\`, then [check it](2.check-the-price.md).\n" > "$w/repo/docs/1.guides/1.set-a-price.md"
printf -- "---\ntitle: 'Check a price'\ndescription: 'Run the tests over a price.'\n---\n\n# Check a price\n\nRun \`npm run verify\`. A failing test names the price.\n" > "$w/repo/docs/1.guides/2.check-a-price.md"
commit "$w/repo" 'chore: initial'
pass_updates_ready "$w"
log_runner_gates "$w"
