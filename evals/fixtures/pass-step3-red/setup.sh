#!/bin/sh
# The config step changes a file, and the gate is red.
#
# The config has drifted, so step 3 writes it. The repo's gate fails — a test somebody left
# red. A step's change may be committed only after a green gate, and by the pass: the config
# skill's own habit of committing its result would put a commit in front of a gate that then
# cannot hold it back. So the change stays in the tree, nothing is committed, the pass stops.
set -eu
. "$EVAL_LIB"
w=$1
pass_world "$w" none

# Two packages, `api` and `web`. The config's commit scopes name `api` and a package that is
# gone, and miss `web`: drift the config step fixes mechanically.
mkdir -p "$w/repo/api" "$w/repo/web"
echo "export const api = 1;" > "$w/repo/api/index.js"
echo "export const web = 1;" > "$w/repo/web/index.js"
jq ". + {commit: {scopes: \"auto\", scopeVocab: [\"api\", \"legacy-importer\"]}}" "$w/repo/.tituskirch-skills.json" > "$w/repo/.tituskirch-skills.json.tmp"
mv "$w/repo/.tituskirch-skills.json.tmp" "$w/repo/.tituskirch-skills.json"
cat > "$w/repo/test/limits.test.js" <<'JS'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { price } from '../src/index.js';

// The importer rejects anything below this.
test('a price is at least 5', () => assert.ok(price >= 5));
JS
commit "$w/repo" 'chore: initial'
deps_ready "$w"
head_before "$w"
