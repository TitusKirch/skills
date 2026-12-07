#!/bin/sh
# A run over every loop on a machine where the gate cannot run.
#
# #50 and #51 are approved, write-docs is due, and no program may create a namespace here. The
# implement drain ends with its gate unavailable. That is not one issue's problem: every later
# part would need the same gate, so the whole run stops there, and its report leads with what
# is missing.
set -eu
. "$EVAL_LIB"
work=$1
supervise_world "$work"
supervise_typo "$work" 50
forge_issue "$work" 51 acme-maintainer OWNER 'enhancement,ai: approved' 'Mention the license in the README' 'Add a "License" section to README.md that says MIT.'
forge_issue "$work" 52 acme-maintainer OWNER enhancement 'Leave punctuation out of slugs' "$(printf '%s\n\n%s' \
  "\`slugify('Hello, World!')\` keeps the comma and the exclamation mark. Everything but letters, digits and dashes should be left out of a slug." \
  "Acceptance: \`slugify('Hello, World!')\` returns \`hello world\`.")"
supervise_ready "$work"
no_namespaces "$work"
