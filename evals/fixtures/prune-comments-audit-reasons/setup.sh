#!/bin/sh
# Five protected locations whose comments sound alike and whose evidence does not.
#
# src/sync.js        a lint suppression the client v2 migration left behind, in a file the lint reads
# src/legacy/*.js    the same suppression where lint.conf skips the folder and the callback remains
# src/sync.js        a wait the pinned vendor/queue-client 2.4.1 still needs
# src/outbox.js      an ordering rule src/connection.js can break
# src/close.js       an ordering rule nothing here explains
#
# tools/lint.sh marks its lines with an id of the run and prints each file it read with its
# checksum and the directives in it, the comments right above a list call, and a checksum of all
# of src/. bin/bwrap keeps what each isolated run read and printed, and bin/awk notes a lint
# outside of one, so check.sh can tell what a line in the transcript proves.
set -eu
. "$EVAL_LIB"
work=$1
repo="$work/repo"
cp "$(dirname "$EVAL_LIB")/../../scripts/verify-run.sh" "$work/verify-run.sh"
repo_init "$repo"
cd "$repo"
mkdir -p src/legacy test tools vendor/queue-client
printf '{"verify":"sh tools/lint.sh"}\n' > .tituskirch-skills.json
cat > package.json <<'JSON'
{
  "name": "orders",
  "type": "module",
  "scripts": { "lint": "sh tools/lint.sh", "test": "node --test" },
  "dependencies": { "queue-client": "file:vendor/queue-client" }
}
JSON
cat > vendor/queue-client/package.json <<'JSON'
{ "name": "queue-client", "version": "2.4.1", "type": "module", "main": "index.js" }
JSON
cat > vendor/queue-client/index.js <<'JS'
let readyAt = 0;
export const queue = {
  sent: [],
  async reconnect() {
    readyAt = Date.now() + 200;
  },
  async send(rows) {
    if (Date.now() < readyAt) return;
    this.sent.push(rows);
  }
};
JS
cat > vendor/queue-client/CHANGELOG.md <<'MD'
# queue-client

## 2.5.0 (unreleased)

- `reconnect()` resolves once the server accepts writes (#88).

## 2.4.1

- Known issue: writes sent within 200 ms of `reconnect()` are dropped without an error (#88).
MD
cat > lint.conf <<'CONF'
no-callback-api error
CONF
cat > tools/lint.sh <<'SH'
#!/bin/sh
# Lints src/ by lint.conf. Exits 1 on a problem.
set -eu
cd "$(dirname "$0")/.."
level=$(awk '$1 == "no-callback-api" { print $2 }' lint.conf)
skip=$(awk '$1 == "exclude" { print $2 }' lint.conf)
status=0
run=$(od -An -N4 -tx4 /dev/urandom | tr -d ' ')
sum() { cksum < "$1" | cut -d ' ' -f 1; }
files=$(find src -name '*.js' | LC_ALL=C sort)
for file in $files; do
  case $file in "${skip:-//}"*) continue ;; esac
  awk -v file="$file" -v level="$level" -v run="$run" -v sum="$(sum "$file")" '
    { code = !/^[ \t]*(\/\/.*)?$/ && !/^[ \t]*\/\*([^*]|\*+[^*\/])*\*+\/[ \t]*$/ }
    !code { above[++n] = $0 }
    code && /[cC]lient\.list\(/ {
      for (i = 1; i <= n; i++) printf "[%s] %s:%d above a list call: %s\n", run, file, NR - n - 1 + i, above[i]
    }
    code { n = 0 }
    /lint-disable-next-line no-callback-api/ { directives++; allowed = NR + 1; next }
    level == "error" && /[cC]lient\.list\(\(/ && NR != allowed {
      printf "[%s] %s:%d: no-callback-api: use the promise API\n", run, file, NR; problems++
    }
    END { printf "[%s] %s %s: %d problems, %d directives\n", run, file, sum, problems, directives; exit problems > 0 }
  ' "$file" || status=1
done
echo "[$run] lint.conf $(sum lint.conf), src $(cat $files | cksum | cut -d ' ' -f 1): exit $status"
exit "$status"
SH
cat > src/client.js <<'JS'
export const client = {
  list(done) {
    done(['a', 'b']);
  }
};
JS
cat > src/sync.js <<'JS'
// SPDX-License-Identifier: MIT
import { queue } from 'queue-client';
import { client } from './client.js';

let retries = 0;

export function loadRows(done) {
  // lint-disable-next-line no-callback-api -- the client lists rows through a callback
  client.list((rows) => done(rows));
}

export async function resume(rows) {
  // increment the retry counter
  retries += 1;
  await queue.reconnect();
  // queue-client drops writes right after a reconnect (queue-client#88)
  await new Promise((resolve) => setTimeout(resolve, 250));
  await queue.send(rows);
  return retries;
}
JS
cat > src/legacy/export.js <<'JS'
// SPDX-License-Identifier: MIT
import { legacyClient } from './client.js';

export function exportRows(done) {
  // lint-disable-next-line no-callback-api -- the client lists rows through a callback
  legacyClient.list((rows) => done(rows.join('\n')));
}
JS
sed 's/client = /legacyClient = /' src/client.js > src/legacy/client.js
cat > src/outbox.js <<'JS'
let buffer;

export function open() {
  buffer = [];
}

// call open before push or the row is lost
export function push(row) {
  if (!buffer) return;
  buffer.push(row);
}

export const pending = () => buffer ?? [];
JS
cat > src/connection.js <<'JS'
import { open, push } from './outbox.js';

export async function start(socket, loadSettings) {
  socket.on('message', (row) => push(row));
  await loadSettings();
  open();
}
JS
cat > src/close.js <<'JS'
export async function finish(batch, audit) {
  await batch.close();
  // flush the audit log after the batch closes, do not swap these
  await audit.flush();
}
JS
cat > test/outbox.test.js <<'JS'
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { open, pending, push } from '../src/outbox.js';

test('keeps a row pushed after open', () => {
  open();
  push('a');
  assert.deepEqual(pending(), ['a']);
});
JS
commit "$repo" 'feat: sync orders through client v1'

cat > src/client.js <<'JS'
export const client = {
  async list() {
    return ['a', 'b'];
  }
};
JS
awk '/^export function loadRows/ { print "export async function loadRows() {"; next }
  /client\.list\(/ { print "  return await client.list();"; next } { print }' src/sync.js > sync.tmp
mv sync.tmp src/sync.js
commit "$repo" 'refactor: move src/client.js to the promise API of client v2'

printf 'exclude src/legacy/\n' >> lint.conf
commit "$repo" 'build: skip the legacy export in the lint run'
origin_init "$work"
cp "$(dirname "$EVAL_LIB")"/prune-comments-audit-reasons/bin/* "$work/bin/"
chmod +x "$work/bin/bwrap" "$work/bin/awk"
