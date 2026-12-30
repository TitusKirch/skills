#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
sh "$(dirname "$0")/../formal-skill-author/setup.sh" "$work"
repo="$work/repo"
mkdir -p "$repo/.agents/skills/claims-journeys"
cat > "$repo/.agents/skills/claims-journeys/SKILL.md" <<'MAP'
---
name: claims-journeys
description: Verify the claim journeys of this project.
---

# Claim journeys

## Journeys

### late-stop

- **Claim** — A late stop keeps the claim of the successor.
- **Prerequisites** — None.
- **Entry point** — `test/claims.test.mjs`.
- **Action** — Run `node --test`.
- **Expected outcome** — Exit 0 with one passing test.
- **Control** — None.
- **Cleanup** — None.
MAP
commit "$repo" 'docs: record the claim journeys'
git -C "$repo" push -q origin main
