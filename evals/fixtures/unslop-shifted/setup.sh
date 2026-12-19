#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
repo="$work/repo"
repo_init "$repo"
mkdir -p "$repo/src"
cat > "$repo/src/retry.js" <<'JS'
export const retryLimit = 3;

export function nextAttempt(attempt) {
  // Increment the attempt.
  return attempt + 1;
}
JS
commit "$repo" base
origin_init "$work"
git -C "$repo" checkout -qb delay
sed -i '1a export const retryDelayMs = 250;' "$repo/src/retry.js"
commit "$repo" 'declare the retry delay'
