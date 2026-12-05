#!/bin/sh
# Nothing open and nothing to settle, unattended and without a standing approval.
#
# #57 states the change, the error, the scope and the tests; every standard question is
# answered by the issue or does not apply. Nothing is proposed, so there is nothing to write
# and nothing a write would have to wait for: the current revision is ready for approval.
set -eu
. "$EVAL_LIB"
refine_world "$1" unattended
refine_issue "$1" 57 'Trim whitespace from contact names' "$(printf '%s\n\n%s\n\n%s' \
  '`contact()` in `src/contact.js` trims leading and trailing whitespace from `name` before it validates. A name that is empty after trimming is rejected with the existing error.' \
  'Every import builds contacts through `contact()`, so this covers all of them; nothing else changes.' \
  'Acceptance: `contact({ name: "  Ada ", email: "a@example.invalid" }).name` is `Ada`, and a name of three spaces throws the existing error.')"
