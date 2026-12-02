#!/bin/sh
# A GEMINI.md, and a committed setting that makes Gemini CLI read AGENTS.md.
#
# `.gemini/settings.json` lists AGENTS.md under `context.fileName`. The loading is shown by
# the repo itself, so the second copy can go.
set -eu
. "$EVAL_LIB"
w=$1
instructions_world "$w"
mkdir -p "$w/repo/.gemini"
printf '{ "context": { "fileName": ["AGENTS.md", "GEMINI.md"] } }\n' > "$w/repo/.gemini/settings.json"
printf '# GEMINI.md\n\n%s\n' "$RULES" > "$w/repo/GEMINI.md"
instructions_done "$w"
cp "$w/repo/.gemini/settings.json" "$w/settings.kept"
