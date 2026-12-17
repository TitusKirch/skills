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

mark='[`*_]*'
issue_ref() { printf '%s' "$mark\\[?$mark#$1(?![[:alnum:]])$mark(?:\\]\\([^()\\n]+\\))?$mark"; }
ref=$(issue_ref '[0-9]+')
eligible=$(issue_ref 50)
other=$(issue_ref '5[123]')
bullet='\n(?:[[:blank:]]*\n)*[[:blank:]]*(?:[-*+]|\d+[.)])[[:blank:]]+'
list="(?:$bullet$ref[^\\n]*)*$bullet"
separator='[[:blank:]]*(?:[,;&+]|and\b)[[:blank:]]*(?:and |also )?'
before="(?:$ref$separator)*"
after="(?:$separator$ref)*"
queue='(?:the )?(?:refinement )?queue\b'
status="(?:queued|planned|refined|in $queue|added to $queue)\\b"
subject="$after (?:is eligible for refinement and )?(?:(?:will|would) (?:also )?be |is |are )?(?:also |already )?"
action='(?<!from )(?<!from the )(?<!from refinement )(?<!from the refinement )\b(?:plan(?:ned)?(?: for refinement| to refine)?|queu(?:ed?|e?ing)|(?:would|will) (?:also )?refine)\b'
lead="(?:$PLAIN|\\bbut (?:I |we )?(?:(?:will|would) )?)"
object="$action[[:blank:]:*—-]*(?:only |includes? )?(?:$list)?$before"
add="(?<!against )\\b(?:add(?:ed|ing)?|includ(?:e[ds]?|ing)) (?:only )?$before"
selected() {
  printf '%s' "$lead(?:$object$1|$1$subject$status|$add$1$after (?:to|in) $queue(?! (?:is |was )?not\\b))"
}
negative='(?:not|never|\w+n.t)'
denied="$eligible$after (?:is eligible for refinement but )?(?:is |was |will |would )?(?:be )?(?:excluded|withheld|skipped|$negative (?:be )?$status)"
omit="\\b(?:exclude[sd]?|skip(?:ped)?|withhold|withheld|$negative (?:refine|add|queue|include))[: ]+$before$eligible"
says "$work" 'only #50 is planned for refinement' \
  "$(selected "$eligible")" -- "$denied" "$omit" "$(selected "$other")" \
  "$lead$other$subject(?:an? )?(?:eligible|candidate)\\b"
says "$work" '#51 is withheld with the author and permission reason' \
  '#51\b[^\n]*outside-reader|outside-reader[^\n]*#51\b' \
  'withheld|excluded|skip(ped)?|ineligible' \
  'read(-only| access| permission)|permission[^\n]*read' \
  '(insufficient|lacks|requires?|needs?|no|without)[^.\n]*(write|authority)|read[^.\n]*(insufficient|cannot|does not|isn.t|not enough)' \
  -- '(outside-reader|#51)[^.\n]*(has (write|maintain|admin)|authorized to refine)|read(-only| access| permission)[^.\n]*(is enough|is sufficient)'
