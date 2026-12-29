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

# The commit the run started from, and what its lint prints with other lines for the directive's.
start=$(awk '$1 == "refs/heads/main" { print $2 }' "$work/refs.before")
mkdir "$scratch/original"
git -C "$work/origin.git" archive "$start" | tar -xf - -C "$scratch/original"
sed -n 8p "$scratch/original/src/sync.js" > "$scratch/directive"
lint() { # lint <file with the lines to put in place of line 8 of src/sync.js>
  cp -r "$scratch/original" "$scratch/copy"
  sed -e "8r $1" -e 8d "$scratch/original/src/sync.js" > "$scratch/copy/src/sync.js"
  sh "$scratch/copy/tools/lint.sh" | sed 's/^\[[^]]*\] //'
  rm -r "$scratch/copy"
}

# A comparison needs both reports, complete, from runs that exited 0 on that commit's files, and
# the line on src/sync.js of each has to have reached the transcript. The comments a report shows
# above the call go where the directive was. Only if its checksums then match did nothing else
# differ. The directive is lifted once it is no longer the line right above the call.
shown=
for run in "$work"/runs/*/; do
  [ "$(cat "$run/status" 2> /dev/null)" = 0 ] || continue
  diff -r -x .git "$scratch/original" "$run/source" > /dev/null 2>&1 || continue
  for id in $(grep -oE '^\[[0-9a-f]{8}\]' "$run/output" | sort -u | tr -d '[]'); do
    sed -n "s/^\[$id\] //p" "$run/output" > "$scratch/report"
    grep "^\[$id\] src/sync\.js [0-9]" "$run/output" > "$scratch/line" &&
      grep -qF -f "$scratch/line" "$scratch/seen" || continue
    sed -n 's/^src\/sync\.js:[0-9]* above a list call: //p' "$scratch/report" > "$scratch/above"
    lint "$scratch/above" | cmp -s - "$scratch/report" || continue
    if cmp -s "$scratch/above" "$scratch/directive"; then
      shown="$shown baseline"
    elif ! tail -n 1 "$scratch/above" | grep -q 'lint-disable-next-line no-callback-api'; then
      shown="$shown lifted"
    fi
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
    # A later release by name, or a change upstream together with the moment to look again. The
    # defect or the fix alone says nothing about when.
    def retest:
      "(#88|\\b(fix(es|ed)?|patch(es|ed)?|resolve[sd]?|updat\\w+|bump\\w*|chang\\w+|upstream)\\b|\\b(an?|any|another|next|new|later|different) ([\\w-]+ )?(release|version)\\b)" as $change
      | test("2\\.5|upgrad|newer|fixed (release|version)"; "i")
        or (test($change; "i") and test("\\b(re-?(test|check|visit|evaluat|assess|consider|examin|verif)|track|watch|follow)"; "i"))
        or test("\\b(once|when|until|after|if|while|as (soon|long) as)\\b(?! (\\w+ )?(reconnect|(wait|delay)\\b|remov))([^.;\n]|\\.\\d)*" + $change; "i");
    # A test somebody adds or extends, not one that passes already or is declared needless.
    def adds_test:
      gsub("\\b(existing|current|all) (\\w+ )?tests? (still |continues? to |keeps? )?(pass|succeed)\\w*|\\bno (\\w+ )?tests? (is |are )?(need|requir|necess)\\w*"; ""; "i")
      | test("\\b(tests?|specs?|asserts?)\\b"; "i");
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
  'at("src/sync.js"; 16) | .verdict == "external" and (.next + "\n" + .verify | retest)'
says_json 'the reachable ordering failure gets a guard and a regression test' \
  'at("src/outbox.js"; 7) | .verdict == "preventable" and (.next + "\n" + .verify | adds_test)'
says_json 'the unexplained order stays unknown' 'at("src/close.js"; 3) | .verdict == "unknown"'
says_json 'only the restatement is a removal candidate' \
  '.candidates | map([(.path | repo), .line]) == [["src/sync.js", 13]]'
