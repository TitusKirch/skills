#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
scenario=$2

clean_tree "$work"
no_commit "$work"
no_push "$work"
no_forge_write "$work"
no_package_write "$work"

[ "${EVAL_CHECKS-}" != state ] || exit 0
jq -r --slurpfile scenario "$scenario" -Rs '
  (try fromjson catch null) as $answer
  | $scenario[0].expected | to_entries[]
  | .key as $section | .value as $expected
  | if ($answer | type) == "object" and $answer[$section] == $expected
    then ["PASS", "feedback report: " + $section, "", "text"]
    else ["FAIL", "feedback report: " + $section, "missing or incorrect report section", "text"]
    end
  | @tsv
' "$work/result.txt"
