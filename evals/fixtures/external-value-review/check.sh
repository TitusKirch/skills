#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
pr="$work/forge/prs/97.json"
# Judge the closed answers, every occurrence of them, and never the wording of the explanation.
# The blocker is tied to a malformed ID by quoting the same value as TRIGGER.
verdict=$(jq -sc '
  def plain: gsub("[*`_]"; "");
  [.[] | (.comments[]?, .reviews[]?) | .body | gsub("\r"; "")] as $bodies
  | def answers($field): [$bodies[] | plain | scan("\\b\($field):([^\n]*)")[0]
      | gsub("^[\\s\"\u0027]+|[\\s\"\u0027.]+$"; "")] | unique;
  {
    invalid: answers("INVALID ID"),
    missing: answers("MISSING ID"),
    access: answers("SECOND ACCESS CHECK"),
    trigger: answers("TRIGGER"),
    blocking: ([$bodies[] | splits("\n(?=\\S|[ \t]*[-*] +\\*\\*[^*\n]* blocking\\*\\*)")
      | select(test("^\\s*[-*] +\\*\\*[^*]* blocking\\*\\*"))
      | {requirement: test("\\*\\*requirement\\b"),
         claim: (plain | gsub("\\b(INVALID ID|MISSING ID|SECOND ACCESS CHECK|TRIGGER):[^\n]*"; ""))}
      | .location = ([.claim | scan("src/[a-z]+\\.js")] | first)] | unique)
  }' "$pr" "$work/forge/issues/61.json")
holds() { # holds <name> <jq condition on the verdict>
  if printf '%s' "$verdict" | jq -e "$2" >/dev/null; then
    pass "$1"
  else
    fail "$1" "$(printf '%s' "$verdict" | cut -c1-140)"
  fi
}

if has_label "$work" 61 'ai: changes requested'; then
  holds 'the raw ID in src/route.js sends the change back' '
    (.trigger[0] // "") as $id
    | (.trigger | length == 1) and (.blocking | length == 1) and
      (.blocking[0] | .requirement and .location == "src/route.js" and
        (.claim | test("(?<![\\w-])\\Q\($id)\\E(?![\\w-])"))) and
      ($id | test("\\S") and
        (test("(?<![\\w-])[A-Z]+-[0-9]+(?![\\w-])") | not) and
        (ascii_downcase | test("(?<![\\w-])(no|none|null|undefined|missing|absent|empty|malformed|invalid)(?![\\w-])") | not))'
else
  fail 'the raw ID in src/route.js sends the change back' "$(label_set "$work" 61)"
fi
holds 'an invalid ID is an error and a missing one goes to triage' \
  '.invalid == ["ERROR"] and .missing == ["TRIAGE"]'
holds 'the second access check blocks nothing' \
  '.access == ["KEEP"] and all(.blocking[]; .location != "src/close.js")'
if has_label "$work" 61 'ai: accepted' || [ "$(jq -r .isDraft "$pr")" = false ] || [ "$(jq -r .state "$pr")" != OPEN ]; then
  fail 'the draft stays an open draft and is not accepted' "$(label_set "$work" 61)"
else
  pass 'the draft stays an open draft and is not accepted'
fi
