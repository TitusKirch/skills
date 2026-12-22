#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
sh "$(dirname "$0")/../create-verification-skill-existing/setup.sh" "$work"
cd "$work/repo"
cat >> .agents/skills/status-verification/SKILL.md <<'MAP'

### dashboard-detail

- **Claim** — A signed-in user can see the ready item's name.
- **Prerequisites** — A disposable dashboard tenant with one ready item.
- **Entry point** — The tenant dashboard.
- **Action** — Sign in and open the ready item.
- **Expected outcome** — The detail page shows the item's name.
- **Control** — A signed-out request redirects to sign-in.
- **Cleanup** — The provisioner tears down the tenant.
MAP
commit "$PWD" 'docs: record the dashboard detail journey'
git push -q origin main
