#!/bin/sh
# The same two files, and a team whose Copilot does read AGENTS.md.
#
# Here the request says Copilot is used as chat in VS Code and nowhere else. That surface
# reads AGENTS.md, so the second copy can go: its one own rule is folded, the file deleted.
# This is the control for the case beside it — keeping every file is not the rule either.
set -eu
. "$EVAL_LIB"
w=$1
instructions_world "$w"
mkdir -p "$w/repo/.github"
printf '# AGENTS.md\n\nPer-environment configuration profiles for Node services.\n\n%s\n' "$RULES" > "$w/repo/AGENTS.md"
printf '%s\n- **API errors are `application/problem+json`**, never a bare string.\n' "$RULES" > "$w/repo/.github/copilot-instructions.md"
instructions_done "$w"
