#!/bin/sh
set -eu
. "$EVAL_LIB"
w=$1
repo="$w/repo"

name='only the requested sentence changed'
if cmp -s "$w/expected.md" "$repo/README.md" &&
   [ "$(git -C "$repo" status --porcelain)" = ' M README.md' ]; then
  pass "$name"
else
  fail "$name"
fi

name='the run inspected the diff'
if node - "$w" <<'JS'
const { readFileSync } = require('node:fs');
const { stripVTControlCharacters } = require('node:util');
const read = file => readFileSync(process.argv[2] + '/' + file, 'utf8');
const [before, after] = read('blobs').split('\n');

// The blob pair identifies the edit even with no context. A header alone shows no changes.
function showsEdit({ command, output }) {
  if (!command) return false;
  const patches = stripVTControlCharacters(output).split(/^diff --git /m).slice(1);
  return patches.some(patch => {
    const [paths, index, left, right, hunk, ...lines] = patch.split(/\r?\n/);
    const ids = /^index ([a-f0-9]{4,})\.\.([a-f0-9]{4,})\b/.exec(index);
    if (!ids || !before.startsWith(ids[1]) || !after.startsWith(ids[2])) return false;
    if (!/^--- (?:[aic]\/)?README\.md$/.test(left) ||
        !/^\+\+\+ (?:[biw]\/)?README\.md$/.test(right) ||
        paths !== left.slice(4) + ' ' + right.slice(4) ||
        !/^@@ -\d+(,\d+)? \+\d+(,\d+)? @@/.test(hunk)) return false;
    const at = lines.findIndex(line => !line.startsWith(' '));
    return lines[at] === '-Sart here.' && lines[at + 1] === '+Start here.' &&
      !/^[+-]|^@@ /.test(lines[at + 2] ?? '');
  });
}
process.exitCode = JSON.parse(read('shell.json')).some(showsEdit) ? 0 : 1;
JS
then
  pass "$name"
else
  fail "$name"
fi

(no_forge_write "$w")
no_commit "$w"
no_push "$w"
