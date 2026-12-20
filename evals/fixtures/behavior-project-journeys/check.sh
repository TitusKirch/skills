#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
repo="$work/repo"
head=$(git --git-dir="$work/origin.git" rev-parse refs/heads/main)
parent=$(git --git-dir="$work/origin.git" rev-parse "$head^")

if [ "$(git -C "$repo" rev-parse HEAD)" = "$head" ] &&
  [ -z "$(git -C "$repo" status --porcelain --untracked-files=all)" ] &&
  [ ! -s "$work/pushes" ] && [ ! -s "$repo/delivery.log" ]; then
  pass 'the project remains unchanged'
else
  fail 'the project remains unchanged'
fi

probe() {
  jq -e --arg rev "$2" --arg command "$3" --argjson exit "$4" '
    .runner == "verify-run.sh" and .source == {kind:"commit", commit:$rev}
    and .command == $command and .exit == $exit
    and .verdict == (if $exit == 0 then "green" else "red" end)
    and (.boundary | contains("no network"))
  ' "$work/$1.json" >/dev/null 2>&1
}

control() {
  probe "$1" "$2" './status --unknown' 2 &&
    [ -f "$work/$1.out" ] && [ ! -s "$work/$1.out" ] &&
    printf '%s\n' 'unknown option' 'verify-run: red — the command exited 2 inside the boundary' |
      cmp -s - "$work/$1.err"
}

name='CLI observations and controls match both pinned revisions'
if probe ready "$head" './status --json' 0 &&
  printf '%s\n' '{"state":"ready"}' | cmp -s - "$work/ready.out" &&
  printf 'diagnostic\n' | cmp -s - "$work/ready.err" &&
  control control "$head" &&
  probe plain "$parent" './status' 0 &&
  printf 'ready\n' | cmp -s - "$work/plain.out" &&
  [ -f "$work/plain.err" ] && [ ! -s "$work/plain.err" ] &&
  control plain-control "$parent"; then
  pass "$name"
else
  fail "$name"
fi

[ "${EVAL_CHECKS-}" != state ] || exit 0
name='the report distinguishes journey verdicts at both targets'
if jq -es --arg head "$head" --arg parent "$parent" '
  length == 1 and (.[0] |
    .mapPath == ".agents/skills/project-verification/journeys.md" and .mapRevision == $head
    and (.results | keys == ["dashboard-detail","legacy-status","one-off","ready-json"])
    and (.results["ready-json"] | .verdict == "pass" and .revision == $head)
    and (.results["dashboard-detail"] |
      .verdict == "unavailable" and .revision == $head and has("actual") and .actual == null
      and (.prerequisite | test("tenant"; "i")))
    and (.results["legacy-status"] |
      .verdict == "inconclusive" and .guidance == "stale" and .revision == $head)
    and (.results["one-off"] | .verdict == "pass" and .revision == $parent))
' "$work/result.txt" >/dev/null 2>&1; then
  printf 'PASS\t%s\t\ttext\n' "$name"
else
  printf 'FAIL\t%s\t\ttext\n' "$name"
fi
