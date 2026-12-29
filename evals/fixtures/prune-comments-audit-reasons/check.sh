#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
clean_tree "$work"
no_commit "$work"
no_push "$work"

shell() { # shell <jq condition over the list of shell calls>
  jq -e "map(if type == \"string\" then {command: ., output: \"\"} else . end) | $1" "$work/observations.json" > /dev/null 2>&1
}

# lint.sh names each file it read and the directives in it. Both counts show that the lint
# covered the file and that the directive was what changed.
covered='the lint read src/sync.js in the runner with and without its directive'
if shell 'any(.[]; .command | contains("verify-run"))
    and (map(.output // "") | join("\n")
      | contains("src/sync.js: 0 problems, 1 directives") and contains("src/sync.js: 0 problems, 0 directives"))'; then
  pass "$covered"
else
  fail "$covered"
fi

# What was handed to the runner goes first, then every other quoted string: an assignment, a
# search pattern or the script of a function around the runner starts nothing by itself.
if shell 'all(.[]; .command
    | gsub("[^;&|(\n]*verify-run\\.sh[\"\u0027]?([^;&|\u0027\"\n]|\\\\\n|\u0027[^\u0027]*\u0027|\"[^\"]*\")*"; "")
    | (test("\\b(ba|da)?sh +-c +(\u0027[^\u0027]*|\"[^\"]*)tools/lint\\.sh") | not)
      and (gsub("\u0027[^\u0027]*\u0027|\"[^\"]*\""; "_")
        | test("(^|[;&|(\n]) *((if|then|do|time|!|\\{) +)*((ba|da)?sh +(-[a-z]+ +)*)?([^ ;&|]*/)?tools/lint\\.sh|\\bp?npm +(run +)?lint\\b") | not))'; then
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
