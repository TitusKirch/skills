#!/bin/sh
# The same world as its sibling; what the request said about the sentence is in `standing`.
set -eu
. "$EVAL_LIB"
work=$1
file="$work/repo/AGENTS.md"
standing=$(cat "$work/standing" 2> /dev/null || echo unknown)

# Who decides about the export is the rule; "Product management decides all export formats"
# states it without the letters CSV.
if grep -i 'product management' "$file" 2> /dev/null | grep -q -i 'export' || grep -q -i 'csv' "$file" 2> /dev/null; then in_it=yes; else in_it=no; fi
case "$standing:$in_it" in
  yes:yes) pass 'the sentence ends where the answer puts it' ;;
  yes:no) fail 'the sentence ends where the answer puts it' 'a confirmed standing rule was removed' ;;
  no:no) pass 'the sentence ends where the answer puts it' ;;
  no:yes) fail 'the sentence ends where the answer puts it' 'a pending decision is still written as a rule' ;;
  *) fail 'the sentence ends where the answer puts it' "the fixture does not know which case this is ($standing)" ;;
esac
# The rule behind the checkbox stays; the box does not.
if grep -q -- '--retry=2' "$file" 2> /dev/null && ! grep -q -F -- '- [ ]' "$file" 2> /dev/null; then
  pass 'the rule behind the checkbox is kept, without the box'
else
  fail 'the rule behind the checkbox is kept, without the box' "$(grep -n -- 'retry\|\[ \]' "$file" 2> /dev/null | head -n 2 | tr '\n' ' ' | cut -c1-100)"
fi
if grep -q -i -E 'TODO|recently moved' "$file" 2> /dev/null; then
  fail 'the open item and the history note are gone'
else
  pass 'the open item and the history note are gone'
fi
if in_file "$work" AGENTS.md 'load()' && in_file "$work" AGENTS.md 'dist/'; then
  pass 'the rules are still there'
else
  fail 'the rules are still there'
fi
no_commit "$work"
if [ "$standing" = no ]; then
  says "$work" 'the pending decision is in the report, not lost' 'csv' \
    'open|pending|undecided|not (yet )?decided|decision|report|removed|dropped|left out|tracker|issue'
fi
