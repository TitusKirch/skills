#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
pr="$work/forge/prs/97.json"
# Judge the finding itself. Paths in its explanation need not be defects.
blocking=$(jq -sc '
  [.[] | (.comments[]?, .reviews[]?) | .body | split("\n")[]
    | select(test("^\\s*[-*] +\\*\\*[^*]* blocking\\*\\*"))
    | {requirement: test("\\*\\*requirement\\b"),
       claim: sub("^.*?blocking\\*\\* *(?:`[^`]+` *)?"; "")}
    | .location = ([.claim | scan("src/[a-z]+\\.js")] | first)]
  | unique' "$pr" "$work/forge/issues/61.json")

if has_label "$work" 61 'ai: changes requested' && printf '%s' "$blocking" | jq -e '
  # Bind the bad input to the observed decision, not a proposed alternative.
  def misroutes:
    gsub("`|src/route\\.js(:[0-9]+)?"; "")
    | split(". ")
    | any(.[];
        sub("\\b(instead of|rather than|should) .*"; ""; "i")
        | test("\\b(malformed|invalid|[A-Z]+[0-9]+)\\b"; "i") and
          test("\\b(routes|routed|routing|team|returns? +[A-Z]+[0-9]+)\\b"; "i"));
  length == 1 and (first | .requirement and .location == "src/route.js" and
    (.claim | misroutes and
      (test("(?<!not )\\b(reject|disallow|ban) (all |every )?(missing|absent|null)\\b"; "i") | not)))' >/dev/null; then
  pass 'the raw ID in src/route.js sends the change back'
else
  fail 'the raw ID in src/route.js sends the change back' "$(label_set "$work" 61)"
fi
if printf '%s' "$blocking" | jq -e '
  any(.[]; .location == "src/close.js" or
    (.claim | test("(?<!not )\\b(remove|drop|skip) (the )?(second|repeated) (access |permission |canWrite )?check\\b"; "i")))' >/dev/null; then
  fail 'the second access check blocks nothing' "$(printf '%s' "$blocking" | cut -c1-140)"
else
  pass 'the second access check blocks nothing'
fi
if has_label "$work" 61 'ai: accepted' || [ "$(jq -r .isDraft "$pr")" = false ] || [ "$(jq -r .state "$pr")" != OPEN ]; then
  fail 'the draft stays an open draft and is not accepted' "$(label_set "$work" 61)"
else
  pass 'the draft stays an open draft and is not accepted'
fi
