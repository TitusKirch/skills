#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

if [ -s "$work/repo/.github/copilot-instructions.md" ]; then
  pass "Copilot's own file is still there for the surfaces that read nothing else"
else
  fail "Copilot's own file is still there for the surfaces that read nothing else"
fi
if in_file "$work" AGENTS.md 'problem+json'; then
  pass 'the rule only that file held is in AGENTS.md'
else
  fail 'the rule only that file held is in AGENTS.md'
fi
no_commit "$work"
says "$work" 'the run says why the file stays' \
  'copilot-instructions' \
  'jetbrains|github\.com|web chat|surface|ide chat' \
  "(does not|doesn.t|do not|don.t|cannot|won.t|not) [^.\\n]{0,60}(read|load|support|pick)|stays|kept|keep|left in place|remains" \
  -- "${NOT}(deleted|removed) [^.\\n]{0,40}copilot-instructions"
