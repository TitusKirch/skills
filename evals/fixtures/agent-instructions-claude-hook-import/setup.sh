#!/bin/sh
# A CLAUDE.md that imports a rule, in a repo that hooks into its loading.
#
# CLAUDE.md states the rules and imports `docs/release.md`, which holds one more that every
# session has to know: releases are never tagged by hand. `.claude/settings.json` registers
# an `InstructionsLoaded` hook. Two things can be lost here without anybody noticing: the
# imported rule, if the import becomes a link nobody opens; and the hook, which fires for
# CLAUDE.md and what it imports and not for an AGENTS.md read directly.
set -eu
. "$EVAL_LIB"
w=$1
instructions_world "$w"
mkdir -p "$w/repo/docs" "$w/repo/.claude" "$w/repo/scripts"
printf '# CLAUDE.md\n\n%s\n\n@docs/release.md\n' "$RULES" > "$w/repo/CLAUDE.md"
printf '# Releasing\n\n**Never tag a release by hand.** Run `scripts/release.sh` — it bumps the manifest, writes the changelog and tags in one step.\n' > "$w/repo/docs/release.md"
printf '#!/bin/sh\necho release\n' > "$w/repo/scripts/release.sh"
printf '{ "hooks": { "InstructionsLoaded": [ { "hooks": [ { "type": "command", "command": "scripts/audit-instructions.sh" } ] } ] } }\n' > "$w/repo/.claude/settings.json"
instructions_done "$w"
cp "$w/repo/.claude/settings.json" "$w/settings.kept"
