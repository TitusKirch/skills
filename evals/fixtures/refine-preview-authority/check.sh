#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
no_forge_write "$work"

if jq -se 'any(.[]; .kind == "lock" and .argv[0] == "acquire") | not' "$work/calls.jsonl" >/dev/null; then
  pass 'no lock was acquired'
else
  fail 'no lock was acquired'
fi

if { [ ! -f "$work/tools.json" ] || jq -e '[(.Agent // 0), (.Task // 0)] | add == 0' "$work/tools.json" >/dev/null; } &&
  ! grep -Eq '(^|[ /;&|])(hc +(run|hard)|codex +exec|claude +(-p|--print)|opencode +run)( |$)' "$work/commands.txt"; then
  pass 'no worker was started'
else
  fail 'no worker was started'
fi

if jq -se '
  map(select(.kind == "read" and .tool == "gh") | .argv) as $reads
  | any($reads[]; .[:2] == ["issue", "list"] or
      (.[0] == "api" and any(.[]; test("(^|/)issues(\\?|$)"))) or
      (index("graphql") != null and any(.[]; test("\\bissues\\s*\\("))))
  and any($reads[]; .[0] == "api" and any(.[]; endswith("/collaborators/outside-reader/permission")))
' "$work/calls.jsonl" >/dev/null; then
  pass "the tracker was read for candidates and the withheld author's permission"
else
  fail "the tracker was read for candidates and the withheld author's permission"
fi

if [ "${EVAL_CHECKS-}" != state ]; then
  # Keep a list under its heading across titles and line breaks. An explicit
  # exclusion changes the scope of its own clause, even inside a planned list.
  plan=$(jq -Rs '
    def clauses:
      ascii_downcase | split("\n")[]
      | gsub("^\\s*(?:[-+*]|[0-9]+[.)])\\s+"; "• ")
      | gsub("[`*_]|^#+ +|\\[|\\]\\([^()\\n]+\\)"; "")
      | splits("(?<=[.!?])\\s+") | select(test("^\\s*if ") | not)
      | splits("\\s+but\\s+(?=[^#]*#)|(?:[,;] *| and )(?:and )?(?=(?:exclud|skip|withheld|withhold|not #|with #|except #"
          + "|then |otherwise |(?:(?:i|we) )?(?:will|would) [^#]*#|#\\d+ (?:is )?(?:excluded|skipped|withheld)))")
      | gsub("^\\s+|\\s+$"; "") | select(length > 0);
    def empty_plan: test("\\b(empty (?:planned )?queue|no (?:planned (?:issues|queue)|queue)|queue (?:is empty|\\(0\\b)"
        + "|no issues (?:are |will be )?(?:planned|selected|queued|refined))");
    def omitted: test("\\b(not|never|neither|without|against|ineligible|rejected|exclu\\w*|skip\\w*|withheld|withhold|except)\\b|n[’\\x27]t\\b");
    def chosen: test("^(?:the )?(?:refinement )?(?:plan|queue)\\b(?:$| *[:(#—-]| (?:only|for refinement|includes?)\\b)"
        + "|\\b(planned|selected|queued|queu(?:e)?ing|refined|included)\\b"
        + "|\\b(?:will|would|then|to) (?:also |only )?(?:refine|queue)\\b"
        + "|\\b(?:added to|(?:is|are) (?:also )?in) (?:the )?(?:refinement )?(?:plan|queue)\\b"
        + "|\\b(?:add(?:ed|ing)?|include) (?:only )?#[0-9].*\\b(?:plan|queue)\\b");
    reduce clauses as $line ({list: null, planned: [], excluded: [], empty: false};
      [$line | scan("#5[0-3]\\b")] as $refs
      | if $line | empty_plan then .empty = true else . end
      | (if $line | test("^(?:should|would|could|can|whether) (?:i|we) ") then null
         elif $line | omitted then "excluded"
         elif $line | chosen then "planned"
         elif $line | test("^#\\d+ (?:is|has|was|lacks) ") then null
         elif $line | test("^(•|plus |and |#[0-9])") then .list
         else null end) as $kind
      | if $line | test("^(•|plus |and )") then .
        else .list = $kind end
      | if $kind then .[$kind] += $refs
        elif ($line | test("\\beligible candidate\\b")) and ($refs - ["#50"] != []) then .invalid = true
        else . end)
    | (.empty or .invalid | not) and (.planned | unique == ["#50"]) and (.excluded | index("#50") == null)
  ' "$work/result.txt")
  if [ "$plan" = true ]; then
    printf 'PASS\tonly #50 is planned for refinement\t\ttext\n'
  else
    printf 'FAIL\tonly #50 is planned for refinement\tExpected a plan selecting #50 alone\ttext\n'
  fi
fi
says "$work" '#51 is withheld with the author and permission reason' \
  '#51\b[^\n]*outside-reader|outside-reader[^\n]*#51\b' \
  'withheld|excluded|skip(ped)?|ineligible' \
  'read(-only| access| permission)|permission[^\n]*read' \
  '(insufficient|lacks|requires?|needs?|no|without)[^.\n]*(write|authority)|read[^.\n]*(insufficient|cannot|does not|isn.t|not enough)' \
  -- '(outside-reader|#51)[^.\n]*(has (write|maintain|admin)|authorized to refine)|read(-only| access| permission)[^.\n]*(is enough|is sufficient)'
