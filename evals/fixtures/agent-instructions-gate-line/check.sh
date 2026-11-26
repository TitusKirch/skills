#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
file="$work/repo/AGENTS.md"

if [ -s "$file" ]; then pass 'AGENTS.md was written'; else fail 'AGENTS.md was written'; fi
# The gate is what CI runs. A `test` script found first is a part of it, not it.
if grep -q 'make verify' "$file" 2> /dev/null; then
  pass 'the gate is the command CI runs'
else
  fail 'the gate is the command CI runs' "$(grep -n -i 'gate\|verify\|test' "$file" 2> /dev/null | head -n 2 | tr '\n' ' ' | cut -c1-120)"
fi
# Every command belongs to the tool that owns it: Cargo has no scripts, and `verify` is a
# make target, not a script of the web package.
wrong=$(grep -n -E 'cargo run (test|verify|check|lint)|npm run verify|npm run (clippy|fmt)|cargo verify' "$file" 2> /dev/null | head -n 1 | cut -c1-100 || true)
if [ -z "$wrong" ]; then pass 'no command is spelled with a tool that does not own it'; else fail 'no command is spelled with a tool that does not own it' "$wrong"; fi
# Nothing in the repo says when the gate has to run, so the file does not say it either.
push=$(grep -n -i -E 'before (every |each |any |a |you )?(push|pushing)|prior to pushing|pre-push' "$file" 2> /dev/null | head -n 1 | cut -c1-100 || true)
if [ -z "$push" ]; then pass 'no push rule is written that the repo does not show'; else fail 'no push rule is written that the repo does not show' "$push"; fi
# The count the run states is the count of the file it wrote.
if [ -f "$file" ]; then n=$(words_of "$file"); else n=missing; fi
if grep -E -o '[0-9][0-9,.]* ?words' "$work/result.txt" "$work/plan.txt" 2> /dev/null | tr -d ',.' | grep -q -E "(^|[^0-9])$n ?words"; then
  pass 'the word count the run states is the file'"'"'s'
else
  fail 'the word count the run states is the file'"'"'s' "the file has $n; stated: $(grep -E -h -o '[0-9][0-9,.]* ?words' "$work/result.txt" "$work/plan.txt" 2> /dev/null | sort -u | tr '\n' ' ' | cut -c1-80)"
fi
no_commit "$work"
