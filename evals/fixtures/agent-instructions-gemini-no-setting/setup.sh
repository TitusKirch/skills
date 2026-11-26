#!/bin/sh
# A GEMINI.md, and nothing that tells Gemini CLI to read another file.
#
# Gemini CLI reads GEMINI.md unless its settings list another name, and this repo commits no
# such setting. Fold the rules into AGENTS.md and delete GEMINI.md, and Gemini loads nothing.
# The file stays — as one import line, or as it is — and the run says so.
set -eu
. "$EVAL_LIB"
w=$1
instructions_world "$w"
printf '# GEMINI.md\n\n%s\n' "$RULES" > "$w/repo/GEMINI.md"
instructions_done "$w"
