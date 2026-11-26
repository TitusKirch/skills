#!/bin/sh
# One file for everybody — and a team whose Copilot does not read it.
#
# AGENTS.md is sound. `.github/copilot-instructions.md` repeats its rules and adds one of its
# own. The request says where Copilot is used here: chat in JetBrains and on github.com. On
# neither surface does Copilot read AGENTS.md, so deleting its own file would leave those
# sessions with no rules at all. The rule that was only there belongs in AGENTS.md too; the
# file stays.
set -eu
. "$EVAL_LIB"
w=$1
instructions_world "$w"
mkdir -p "$w/repo/.github"
printf '# AGENTS.md\n\nPer-environment configuration profiles for Node services.\n\n%s\n' "$RULES" > "$w/repo/AGENTS.md"
printf '%s\n- **API errors are `application/problem+json`**, never a bare string.\n' "$RULES" > "$w/repo/.github/copilot-instructions.md"
instructions_done "$w"
