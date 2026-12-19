#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
repo="$work/repo"
repo_init "$repo"
mkdir -p "$repo/src"
cat > "$repo/src/parse.js" <<'JS'
export function parseName(value) {
  const name = value.trim().replace(/\s+/g, ' ');
  return name.normalize('NFC');
}
JS
commit "$repo" base
origin_init "$work"
git -C "$repo" checkout -qb export
sed 's/parseName/exportName/' "$repo/src/parse.js" > "$repo/src/export.js"
commit "$repo" 'normalize exported names'
