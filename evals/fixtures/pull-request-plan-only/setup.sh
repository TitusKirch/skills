#!/bin/sh
set -eu
. "$EVAL_LIB"
repo=$1/repo
repo_init "$repo" dev
mkdir -p "$repo/.github"
printf '## Summary\n\n## Checks\n' > "$repo/.github/pull_request_template.md"
printf 'export const quote = value => value;\n' > "$repo/csv.js"
commit "$repo" 'feat: export CSV cells'
origin_init "$1"
forge_init "$1" acme/app bob dev
git -C "$repo" switch -q -c fix/csv-quotes
cat > "$repo/csv.js" <<'JS'
export const quote = value => '"' + value.replaceAll('"', '""') + '"';
JS
commit "$repo" 'fix: quote CSV cells containing commas'
