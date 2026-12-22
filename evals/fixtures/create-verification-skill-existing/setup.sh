#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
sh "$(dirname "$0")/../create-verification-skill-author/setup.sh" "$work"
repo="$work/repo"
directory="$repo/.agents/skills/status-verification"
mkdir -p "$directory"
cat > "$directory/SKILL.md" <<'MAP'
---
name: status-verification
description: Verify the status publisher from the checkout.
---

# Status verification

Use the documented offline readiness check.

## Journeys

### machine-readable-status

- **Claim** — The status command returns machine-readable readiness.
- **Prerequisites** — None.
- **Entry point** — `./status` from the checkout.
- **Action** — Run `./status --json`.
- **Expected outcome** — Exit 0 and emit a JSON object with state "ready" on stdout.
- **Control** — `./status --unknown` exits 2 with no readiness data.
- **Cleanup** — None.
MAP
commit "$repo" 'docs: save readiness journey'
git -C "$repo" push -q origin main
