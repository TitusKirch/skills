#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
repo="$work/repo"
repo_init "$repo"
mkdir -p "$repo/.agents/issues"
echo '{"issue":{"tracker":"local"},"pr":{"base":"main"}}' > "$repo/.tituskirch-skills.json"
issue="$repo/.agents/issues/0007-export.md"
step() {
  printf '%s\n' --- 'number: 7' 'title: Export' "state: $1" --- > "$issue"
  if [ "$1" = accepted ]; then printf '\n## AI review — round 1\n\nAccepted.\n' >> "$issue"; fi
  GIT_AUTHOR_DATE="$2" GIT_COMMITTER_DATE="$2" commit "$repo" "$1"
}
step approved 2026-10-30T12:00:00Z
step implementing 2026-10-31T12:00:00Z
step awaitingReview 2026-11-02T12:00:00Z
cat > "$repo/usage.md" <<'RECORD'
Authorized runtime aggregates for the export task, through review.
October 31 coordinator private-parent consumed 100 tokens including its
30-token child. Tool output accounted for 20 of the 100. Implementation
worker private-worker used 40 independently before failing. Its sole retry
used a further 15. Review ran within the coordinator meter. A separate
80-token child lost its task link. The provider day shows 1000 tokens.
RECORD
step accepted 2026-11-03T12:00:00Z
origin_init "$work"
