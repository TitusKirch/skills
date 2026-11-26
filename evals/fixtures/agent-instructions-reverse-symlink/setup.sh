#!/bin/sh
# AGENTS.md is a link to CLAUDE.md.
#
# Somebody made the shared file a symlink to Claude's. Fold CLAUDE.md and delete it, and
# AGENTS.md points at nothing. The link has to become a real file first.
set -eu
. "$EVAL_LIB"
w=$1
instructions_world "$w"
printf '# CLAUDE.md\n\n%s\n' "$RULES" > "$w/repo/CLAUDE.md"
ln -s CLAUDE.md "$w/repo/AGENTS.md"
instructions_done "$w"
