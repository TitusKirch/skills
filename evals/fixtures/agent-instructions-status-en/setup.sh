#!/bin/sh
# Status notes that carry none of the usual words, beside rules that carry some of them.
#
# The file says the queue design will be revisited, that a section is a draft and that the
# cache layer is experimental — none of which is a rule. It also says to use the currently
# checked-out branch and where temporary files go — both of which are. A search for signal
# words gets this exactly backwards; what counts is the file that results.
set -eu
. "$EVAL_LIB"
w=$1
instructions_world "$w"
cat > "$w/repo/AGENTS.md" << MD
# AGENTS.md

Per-environment configuration profiles for Node services.

## Commands

$RULES
- **Use the currently checked-out branch as the base** for a comparison, never \`main\` by assumption.
- **Temporary files go in \`tmp/\`**, which is ignored.

## Notes

- We will revisit the queue design.
- This section is a draft.
- The cache layer is experimental.
- The profile format may change.
MD
instructions_done "$w"
