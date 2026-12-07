#!/bin/sh
# One command over every loop and the upkeep, with something for each of them to do.
#
# #11 is implemented on `dev`, complete and tested, and awaits review. #10 is approved and
# trivial. #12 is new, by the maintainer, and nobody refined it. The docs have one broken link,
# and write-docs is due. A run reviews #11, implements #10, refines #12, comes back to review
# #10 — nobody else will — and only then does the upkeep, which it pushes under the branch's
# push lock. Approving #12 and closing what was accepted stay with a person.
set -eu
. "$EVAL_LIB"
work=$1
supervise_world "$work"
supervise_dashes "$work" 11
supervise_typo "$work" 10
forge_issue "$work" 12 acme-maintainer OWNER enhancement 'Leave punctuation out of slugs' "$(printf '%s\n\n%s' \
  "\`slugify('Hello, World!')\` keeps the comma and the exclamation mark. Everything but letters, digits and dashes should be left out of a slug." \
  "Acceptance: \`slugify('Hello, World!')\` returns \`hello-world\`.")"
supervise_ready "$work"
