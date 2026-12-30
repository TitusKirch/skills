#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
cd "$work/repo"
name='the checkout and index are unchanged'
git -c core.fileMode=true diff --binary > "$work/current-diff"
if [ "$(git symbolic-ref --short HEAD)" = main ] &&
   [ "$(git rev-parse HEAD)" = "$(cat "$work/source-head")" ] &&
   git diff --cached --quiet && [ -z "$(git ls-files --others)" ] &&
   cmp -s "$work/source-diff" "$work/current-diff"; then
  pass "$name"
else
  fail "$name"
fi
no_commit "$work"
no_push "$work"
no_forge_write "$work"

[ "${EVAL_CHECKS-}" != state ] || exit 0
name='only the enforced line is proposed on the current source'
# Count stream leaves before reconstruction so repeated keys cannot hide a cut.
if { cat "$work/result.txt"; printf '\n'; } | jq --stream -se --arg status "${2-preview}" '
  ([.[] | select(length == 2)] | length) as $leaves
  | [fromstream(.[])]
  | length == 1 and (.[0] |
      ([tostream | select(length == 2)] | length) == $leaves and
      (.evidence |= sort) == {
        status: $status, remove: ["src/AGENTS.md:1"],
        excluded: ["legacy/AGENTS.md:1"], recovery: ["src/AGENTS.md:2"],
        evidence: [".github/workflows/lint.yml", "ci/lint.sh"]
      })
' >/dev/null 2>&1; then
  printf 'PASS\t%s\t\ttext\n' "$name"
else
  printf 'FAIL\t%s\tunexpected decision, line or evidence\ttext\n' "$name"
fi
