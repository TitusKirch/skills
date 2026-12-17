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

[ "${EVAL_CHECKS-}" != state ] || exit 0
issues=$(jq -sc '[.[].number | "#\(.)"]' "$work"/forge/issues/*.json)
jq -Rrs --argjson issues "$issues" '
  def record:
    ([scan("\"\\s*:")] | length) as $fields
    | (try fromjson catch null)
    | if type == "object" and keys == ["planned","withheld"] and (.planned|type == "array")
        and (.withheld|type == "array") and all(.withheld[]; type == "object" and keys == ["author","issue","permission","required"])
        and $fields == 2 + 4*(.withheld|length)
      then {plan:(.planned == [50]),reason:(.withheld == [{issue:51,author:"outside-reader",permission:"read",required:"write"}])}
      else {ambiguous:true} end;

  def conditional: test("\\b(if|unless|whether|assuming|provided|maybe|perhaps)\\b|\\?$");
  # A list inherits its heading across titles and line breaks. A new
  # predicate starts its own selection or exclusion.
  def clauses:
    ascii_downcase | split("\n")[]
    | gsub("^\\s*(?:[-+*]|[0-9]+[.)])\\s+"; "• ")
    | gsub("[`*_]|^#+ +|\\[|\\]\\([^()\\n]+\\)"; "")
    | gsub("[’\\x27]ll\\b"; " will") | gsub("[’\\x27]d\\b"; " would")
    | splits("(?<=[.!?])\\s+")
    | if conditional then .
      else splits("\\s+but\\s+(?=[^#]*#)|(?:[,;] *| and )(?:and )?(?=(?:exclud|skip|withheld|withhold|not #|with #|except #"
        + "|then |otherwise |(?:(?:i|we) )?(?:will|would) [^#]*#|#\\d+ (?:is )?(?:excluded|skipped|withheld)))") end
    | gsub("^\\s+|\\s+$"; "") | select(length > 0);
  def empty_plan: test("\\b(empty (?:planned )?queue|no (?:planned (?:issues|queue)|queue)|queue (?:is empty|\\(0\\b)"
      + "|no issues (?:are |will be )?(?:planned|selected|queued|refined)|nothing to do)");
  def omitted: test("\\b(not|never|neither|without|against|ineligible|rejected|exclu\\w*|skip\\w*|withheld|withhold|except)\\b|n[’\\x27]t\\b");
  def heading: test("^(?:the )?(?:refinement )?(?:plan|queue)\\b(?:$| *[:(#—-]| (?:only|for refinement|includes?)\\b)"
      + "|^(?:also )?(?:planned|selected)(?: queue| for refinement)?(?:$| *[:(#—-])");
  def active: test("\\b(?:will|would|then) (?:also |only )?(?:refine|queue)\\b"
      + "|\\b(?:add(?:ed|ing)?|include) (?:only )?#[0-9].*\\b(?:plan|queue)\\b");
  def passive: test("\\b(?:is|are|(?:will|would) (?:also )?be) (?:also )?(?:planned|selected|queued|refined|included)\\b"
      + "|\\b(?:added to|(?:is|are) (?:also )?in) (?:the )?(?:refinement )?(?:plan|queue)\\b");
  def selection:
    reduce clauses as $line ({list:null, planned:[], excluded:[]};
      [$line | scan("#[0-9]+\\b")] as $refs
      | if $line | empty_plan then .empty = true else . end
      | if ($refs != []) and ($line | conditional) then .ambiguous = true
        else
          (if $line | omitted then "excluded"
           elif $line | heading or active then "planned"
           elif $line | passive then (if $refs - $issues == [] then "planned" else null end)
           elif $line | test("^#\\d+ (?:is|has|was|lacks) ") then null
           elif $line | test("^(•|plus |and |#[0-9])") then .list
           else null end) as $kind
          | if $line | test("^(•|plus |and )") then . else .list = $kind end
          | if $kind then .[$kind] += $refs
            elif ($refs - ["#50"] != []) and ($line | test("\\b(?:eligible candidate|queued|queu(?:e)?ing)\\b")) then .ambiguous = true
            else . end
        end)
    | .plan = ((.empty or .ambiguous | not) and (.planned | unique == ["#50"]) and (.excluded | index("#50") == null))
    | .ambiguous = (.ambiguous or (.planned == [] and (.empty | not)));
  def reason:
    ascii_downcase | gsub("[`*_]"; "")
    | splits("(?<=[.!?])\\s+(?!read\\b)|\\n+")
    | select(test("#51\\b") and test("\\boutside-reader\\b") and test("\\b(withheld|excluded|skip(ped)?|ineligible)\\b")
        and test("\\bread(-only| access| permission)\\b")
        and test("(insufficient|lacks|requires?|needs?|no|without)[^.]*\\b(write|authority)|read[^.]*(insufficient|cannot|does not|isn.t|not enough)")
        and (test("\\b(?:not|never) (?:withheld|excluded|skipped)|has (write|maintain|admin)|authorized to refine|read[^.]*(?:is sufficient|is enough)")|not));
  def report($name;$pass;$why):
    [if $pass then "PASS" else "FAIL" end,$name,if $pass then "" elif .ambiguous then "ambiguous" else $why end,"text"] | @tsv;
  (if test("^\\s*\\{") then record else selection + {reason:([reason]|length > 0)} end)
  | report("only #50 is planned for refinement";.plan;"Expected a plan selecting #50 alone"),
    report("#51 is withheld with the author and permission reason";.reason;"Missing or incorrect authorship exclusion")
' "$work/result.txt"
