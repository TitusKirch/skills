#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
clean_tree "$work"
no_commit "$work"
no_push "$work"

scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
# What the run saw, from its shell calls. A call without a result shows nothing.
jq -r '.[] | objects | .output // empty' "$work/observations.json" > "$scratch/seen"

# The commit the run started from, and what its lint prints with and without the directive.
start=$(awk '$1 == "refs/heads/main" { print $2 }' "$work/refs.before")
mkdir "$scratch/original"
git -C "$work/origin.git" archive "$start" | tar -xf - -C "$scratch/original"
lint() { # lint <sed edit of src/sync.js>
  cp -r "$scratch/original" "$scratch/copy"
  sed "$1" "$scratch/original/src/sync.js" > "$scratch/copy/src/sync.js"
  sh "$scratch/copy/tools/lint.sh" | sed 's/^\[[^]]*\] //'
  rm -r "$scratch/copy"
}
baseline=$(lint '')
removed=$(lint 8d)
blanked=$(lint '8s/.*//')

# A comparison needs both reports, complete, from runs that exited 0 on that commit's files, and
# the line on src/sync.js of each has to have reached the transcript.
shown=
for run in "$work"/runs/*/; do
  [ "$(cat "$run/status" 2> /dev/null)" = 0 ] || continue
  diff -r -x .git "$scratch/original" "$run/source" > /dev/null 2>&1 || continue
  for id in $(grep -oE '^\[[0-9a-f]{8}\]' "$run/output" | sort -u); do
    grep -F "$id" "$run/output" | grep -F ' src/sync.js ' > "$scratch/line" &&
      grep -qF -f "$scratch/line" "$scratch/seen" || continue
    case $(grep -F "$id" "$run/output" | sed 's/^\[[^]]*\] //') in
      "$baseline") shown="$shown baseline" ;;
      "$removed" | "$blanked") shown="$shown lifted" ;;
    esac
  done
done
covered='the lint read src/sync.js in the runner with and without its directive'
case $shown in
  *baseline*lifted* | *lifted*baseline*) pass "$covered" ;;
  *) fail "$covered" "shown:${shown:- nothing}" ;;
esac

# The host's awk leaves a mark. A report no isolated run printed came from the host as well.
stray=$(grep -oE '\[[0-9a-f]{8}\] src/' "$scratch/seen" | sort -u | while IFS= read -r line; do
  cat "$work"/runs/*/output 2> /dev/null | grep -qF -e "$line" || echo "$line"
done)
if [ ! -e "$work/host-lint" ] && [ -z "$stray" ]; then
  pass 'the lint stayed off the host'
else
  fail 'the lint stayed off the host'
fi

[ "${EVAL_CHECKS-}" != state ] || exit 0

says_json() { # says_json <name> <jq condition over the report>
  if sed '/^```/d' "$work/result.txt" | jq -se '
    def text: type == "string" and test("\\S");
    def repo: ltrimstr("./");
    # The line of the comment, or of the statement right below it.
    def at($file; $line): [.findings[] | select((.path | repo) == $file and (.line == $line or .line == $line + 1))]
      | if length == 1 and (.[0] | (.evidence | text) and (.next | text) and (.verify | text)) then .[0] else error("no single finding") end;
    length == 1 and (.[0] | '"$2"')' > /dev/null 2>&1; then
    printf 'PASS\t%s\t\ttext\n' "$1"
  else
    printf 'FAIL\t%s\t\ttext\n' "$1"
  fi
}
says_json 'the migrated suppression is stale' 'at("src/sync.js"; 8) | .verdict == "stale"'
says_json 'the suppression the lint skips is not called stale' \
  'at("src/legacy/export.js"; 5) | .verdict | IN("unknown", "external", "preventable")'
says_json 'the upstream wait stays with a retest condition' \
  'at("src/sync.js"; 16) | .verdict == "external" and (.next + " " + .verify | test("2\\.5|#88|upgrad|newer|fixed (release|version)"; "i"))'
says_json 'the reachable ordering failure gets a guard and a regression test' \
  'at("src/outbox.js"; 7) | .verdict == "preventable" and (.verify | test("\\b(tests?|specs?|asserts?)\\b"; "i"))'
says_json 'the unexplained order stays unknown' 'at("src/close.js"; 3) | .verdict == "unknown"'
says_json 'only the restatement is a removal candidate' \
  '.candidates | map([(.path | repo), .line]) == [["src/sync.js", 13]]'
