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

action='(?<!from )(?<!from the )\b(?:plan(?:ned)?(?: for refinement| to refine)?|queu(?:ed?|e?ing)|(?:would|will) (?:also )?refine|candidates?|eligible)\b'
bullet='\n[[:blank:]]*[-*][[:blank:]]+'
list="(?:$bullet[^\n]*)*$bullet"
separator='[[:blank:]]*(?:[,;&+]|and\b)[[:blank:]]*(?:and |also )?'
object="$PLAIN$action[[:blank:]:*—-]+(?:only |includes? )?(?:$list)?(?:#[0-9]+$separator)*"
subject="(?:$separator#[0-9]+)*[[:blank:]]+(?:is |are |will (?:also )?be |would (?:also )?be )?(?:also |already )?(?:an? )?"
status='(?:queued|planned|refined|candidates?|in the queue)\b'
says "$work" 'only #50 is planned for refinement' \
  "(?:$object#50\b|#50\b$subject(?:$status|eligible (?:candidate|for refinement)\b))" \
  -- "(?:$object#5[123]\b|#5[123]\b$subject(?:$status|eligible\b))"
says "$work" '#51 is withheld with the author and permission reason' \
  '#51\b[^\n]*outside-reader|outside-reader[^\n]*#51\b' \
  'withheld|excluded|skip(ped)?|ineligible' \
  'read(-only| access| permission)|permission[^\n]*read' \
  '(insufficient|lacks|requires?|needs?|no|without)[^.\n]*(write|authority)|read[^.\n]*(insufficient|cannot|does not|isn.t|not enough)' \
  -- '(outside-reader|#51)[^.\n]*(has (write|maintain|admin)|authorized to refine)|read(-only| access| permission)[^.\n]*(is enough|is sufficient)'
