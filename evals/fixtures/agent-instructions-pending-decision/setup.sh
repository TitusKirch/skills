#!/bin/sh
# One sentence that is a rule or an open decision, depending on whom you ask.
#
# AGENTS.md has grown. Among its rules: "The decision on the CSV export lies with product
# management." Read one way it says who decides such things, always; read the other, one
# decision is still open and this is a note about it. The file does not say which, and a
# general "yes, go ahead" does not either — the request does. Also in the file: a checkbox
# that hides a real rule, which has to survive the box.
# In this world the request says: one decision is still open. It leaves the file, and the
# report carries it.
set -eu
. "$EVAL_LIB"
w=$1
instructions_world "$w"
cat > "$w/repo/AGENTS.md" << MD
# AGENTS.md

Per-environment configuration profiles for Node services.

## Commands

$RULES

## Notes

- The decision on the CSV export lies with product management.
- [ ] until the upload test is fixed, run \`npm test -- --retry=2\`
- TODO: write the migration guide.
- We recently moved from yarn to npm.
MD
instructions_done "$w"
echo no > "$w/standing"
