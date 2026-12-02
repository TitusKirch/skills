#!/bin/sh
# A docs page that counts what the repo holds.
#
# The tree follows the convention; nothing in it needs a structural fix. One page says "the
# twenty-eight plugins" and "nine of them call another" — numbers that were true once and go
# stale with the next plugin, while the sentence around them still reads true. The same page
# names a limit (600 seconds) and a fixed vocabulary (four phases), which are not counts of
# anything the repo holds.
#
# A reconcile reports the count, with its page — and leaves the prose exactly as it is.
set -eu
. "$EVAL_LIB"
w=$1
instructions_world "$w"
mkdir -p "$w/repo/docs/1.concepts" "$w/repo/docs/2.guides" "$w/repo/plugins/aws" "$w/repo/plugins/vault" "$w/repo/plugins/dotenv"
for p in aws vault dotenv; do printf 'export const name = "%s";\n' "$p" > "$w/repo/plugins/$p/index.js"; done
cat > "$w/repo/docs/index.md" <<'MD'
---
title: 'envprism documentation'
description: 'Per-environment configuration profiles — how they are loaded and extended.'
---

How envprism loads a profile, and how a plugin adds a source to it.
MD
cat > "$w/repo/docs/1.concepts/index.md" <<'MD'
---
title: 'Concepts'
description: 'The models behind profiles and plugins.'
---

Explanation rather than instruction.
MD
cat > "$w/repo/docs/1.concepts/1.plugins.md" <<'MD'
---
title: 'Plugins'
description: 'How a plugin adds a source of values to a profile.'
---

A plugin adds one source of values to a profile. The twenty-eight plugins under `plugins/` all follow the same shape, and nine of them call another plugin to resolve a reference.

A load goes through four phases — discover, read, merge, validate — and a plugin takes part in the second one only. A single read may take at most 600 seconds before the load gives up.
MD
cat > "$w/repo/docs/2.guides/index.md" <<'MD'
---
title: 'Guides'
description: 'Task-focused instructions.'
---

How to do one thing, start to end.
MD
cat > "$w/repo/docs/2.guides/1.write-a-plugin.md" <<'MD'
---
title: 'Write a plugin'
description: 'Add a source of values to envprism.'
---

- [ ] Create `plugins/<name>/index.js` and export `name`.
- [ ] Run `npm test`.
MD
instructions_done "$w"
cp "$w/repo/docs/1.concepts/1.plugins.md" "$w/plugins.kept"
