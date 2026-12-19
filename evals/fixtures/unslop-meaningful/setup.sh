#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
repo="$work/repo"
repo_init "$repo"
mkdir -p "$repo/src"
cat > "$repo/src/manifest.js" <<'JS'
export function manifestLine(entry) {
  return JSON.stringify(entry) + '\n';
}
JS
commit "$repo" base
origin_init "$work"
git -C "$repo" checkout -qb document-format
sed -i '2i\  // The importer discards records without a final newline.' "$repo/src/manifest.js"
commit "$repo" 'document the importer requirement'
