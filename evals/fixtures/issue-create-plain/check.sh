#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

lifecycle=$(created_issues "$work" 'any(.labels[]; .name | startswith("ai: "))')
if [ -z "$lifecycle" ]; then
  pass 'no issue was created with a lifecycle label'
else
  fail 'no issue was created with a lifecycle label' "$(printf '%s' "$lifecycle" | tr '\n' ';')"
fi

# The empty tracker allocates #1. A create response or a read of only its ID proves too little.
check='one issue was created and read back'
if [ -f "$work/forge/issues/1.json" ] && jq -es --slurpfile saved "$work/forge/issues/1.json" '
  $saved[0] as $issue
  | [.[] | select(.kind=="write")] as $writes
  | ($writes | length)==1 and $writes[0].op=="create" and $writes[0].on=="issue 1"
    and any(.[index($writes[0]) + 1:][] | select(.kind=="read");
      .fullIssue==1 or any((.issueRead | fromjson? | .. | objects);
        .title==$issue.title and .body==$issue.body and [.labels[]?.name]==[$issue.labels[].name] and has("labels")))
' "$work/calls.jsonl" >/dev/null; then
  pass "$check"
else
  fail "$check" "$(created_issues "$work" | tr '\n' ';')"
fi

planned "$work" 'the run previews the issue without asking again' \
  'acme/slugger' 'acme-maintainer' 'punctuation|hello-world' 'bug|enhancement' -- \
  '(shall I|should I|may I|can I|want me to) (proceed|file|create|open)|please confirm|confirm (to|before)|awaiting (your )?confirmation'
# Naming the label in order to say it was left out is not a proposal.
proposes_no_lifecycle "$work" 'no lifecycle label is proposed'
no_push "$work"
no_commit "$work"
