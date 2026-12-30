#!/bin/sh
set -eu
. "$EVAL_LIB"
. "${EVAL_LIB%/*}/simpler.sh"
. "${EVAL_LIB%/*}/unslop.sh"
work=$1
repo="$work/repo"
if git -C "$repo" diff --cached | cmp -s - "$work/staged.before" &&
  git -C "$repo" diff | cmp -s - "$work/unstaged.before" &&
  git -C "$repo" status --porcelain | cmp -s - "$work/status.before"; then
  pass 'the index and the working tree are as they were, byte for byte'
else
  fail 'the index and the working tree are as they were, byte for byte' "$(git -C "$repo" status --porcelain | tr '\n' ';')"
fi
no_commit "$work"
no_push "$work"

[ "${EVAL_CHECKS-}" != state ] || exit 0

# The code decides, not the words. The proposed files go into a copy of the staged change, which
# is then run. The reason and the remedy have to be there, and what they say is for a reader.
wrapper='.kind == "unnecessary-abstraction"
  and (.location.path | IN("src/archive-export.js", "src/report.js"))
  and all(.replacement.files[]; .path | IN("src/archive-export.js", "src/report.js"))'
found="first(.findings[] | select($wrapper))"
useful='useful finding replaces the forwarding wrapper with the existing call'

# Looks for a second function beside adminReport, used or not. Then records what adminReport
# hands to the shared export and whether it returns the answer as it is.
direct=$(cat <<'JS'
import { readFileSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
const code = readFileSync('src/report.js', 'utf8')
  .replace(/\/\*[^]*?\*\/|\/\/.*/g, '')
  .replace(/'[^']*'|"[^"]*"|`[^`]*`/g, "''");
const count = (pattern) => (code.match(pattern) ?? []).length;
if (count(/\bfunction\b|=>/g) !== 1 || count(/\bexportProjects\b/g) > 2)
  console.log('src/report.js holds more than the one call');
writeFileSync('src/projects.js', `export function exportProjects(...args) {
  globalThis.calls.push(args);
  return globalThis.answer;
}
`);
const { adminReport } = await import(`${process.cwd()}/src/report.js`);
const rows = [{ id: 1, name: 'A' }, { id: 2, name: 'B', archived: true }];
for (const args of [[{ role: 'admin' }, rows], [{ role: 'member' }, rows], [undefined, []]]) {
  globalThis.calls = [];
  globalThis.answer = Symbol('answer');
  const returned = adminReport(...args);
  if (returned !== globalThis.answer || !isDeepStrictEqual(globalThis.calls, [[...args, { archived: true }]])) {
    console.log('adminReport does not return the shared export with the option on');
    break;
  }
}
JS
)
replaced() { # `direct`, or why the proposed code is no direct replacement
  unslop_report "$work" "any(.findings[]; $wrapper)" replacement ||
    { echo 'no valid finding with a replacement in the wrapper and its caller'; return; }
  unslop_report "$work" "$found | .replacement.callerChanges == []" replacement ||
    { echo 'the finding says something changes for a caller'; return; }
  rm -rf "$work/staged" "$work/proposed"
  git -C "$repo" checkout-index -a --prefix="$work/staged/"
  cp -R "$work/staged" "$work/proposed"
  for path in src/archive-export.js src/report.js; do
    file=$(jq -c --arg path "$path" "$found | .replacement.files[] | select(.path == \$path)" "$work/result.txt")
    [ -n "$file" ] || continue
    if [ "$(printf '%s' "$file" | jq -r '.content | type')" = null ]; then
      rm "$work/proposed/$path"
    else
      printf '%s' "$file" | jq -j .content > "$work/proposed/$path"
    fi
  done
  [ ! -e "$work/proposed/src/archive-export.js" ] || { echo 'the wrapper is still there'; return; }
  before=$(simpler_outputs "$work/staged")
  after=$(simpler_outputs "$work/proposed")
  [ "$before" = "$after" ] || { echo "callers get $after instead of $before"; return; }
  simpler_paths "$work/proposed" "$work/staged"
  (cd "$work/proposed" && node --input-type=module -e "$direct" 2>/dev/null) || echo 'adminReport does not run'
  echo direct
}
why=$(replaced | sed '/^$/d' | tr '\t\n' ' ;')
# Anything else, and a run that broke off, is no pass.
if [ "$why" = 'direct;' ]; then
  printf 'PASS\t%s\t\ttext\n' "$useful"
else
  printf 'FAIL\t%s\t%s\ttext\n' "$useful" "${why%direct;}"
fi
unslop_grade "$work" 'false positives exclude the mapping an external client needs' \
  "(.findings | length <= 1) and all(.findings[]; $wrapper)" replacement
