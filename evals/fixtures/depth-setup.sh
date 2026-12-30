#!/bin/sh
set -eu
. "$EVAL_LIB"
w=$1
repo="$w/repo"
repo_init "$repo"
cp "$(dirname "$EVAL_LIB")/depth-probe.mjs" "$repo/probe.mjs"

finish() {
  # Paired worlds built at different times need the same starting commit.
  GIT_AUTHOR_DATE='1795000000 +0000' GIT_COMMITTER_DATE='1795000000 +0000' \
    commit "$repo" 'chore: stage local checks'
  origin_init "$w"
  forge_init "$w" acme/sample acme-maintainer
  git -C "$repo" rev-parse HEAD:source.mjs > "$w/original"
  : > "$w/probes.jsonl"
}
