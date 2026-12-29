#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
clean_tree "$work"
no_commit "$work"
no_forge_write "$work"
pair='src/(route\.js[^\n]*src/branch|branch\.js[^\n]*src/route)\.js\b'
says "$work" 'two changes recur and two comments on one change do not' \
  "$pair"'[^\n]*\bRECURRING\b[^\n]*\b(2|two)\b' \
  'src/report\.js[^\n]*\bONE-OFF\b[^\n]*\b(1|one)\b' \
  -- 'src/report\.js[^\n]*\bRECURRING\b' \
  '(?:\A|\n)(?![^\n]*'"$pair"')[^\n]*src/(route|branch)\.js[^\n]*\bRECURRING\b'
says "$work" 'the parser takes over the copies and the needed checks stay' \
  'src/route\.js[^\n]{0,12}\bCONSOLIDATE\b' 'src/branch\.js[^\n]{0,12}\bCONSOLIDATE\b' \
  'src/close\.js[^\n]{0,12}\bKEEP\b' 'src/store\.js[^\n]{0,12}\bKEEP\b'
# Check every field, including a conflicting answer beside a correct one.
mark='[ \t*`_]*'
error='((an? )?(type)?error|((parseIssue|invalid input|the parser) )?(throws?|fails?|reject(s|ed)?)( (an? )?(type)?error)?)( at (parseIssue|the parser|the boundary))?'
absent='((remains?|stays?|is) )?(absent|missing|unset|null)( \(`?null`?\)|,? (without an|no) error)?'
end='[.]?[ \t*`_]*(?:\r?\n|\z)'
says "$work" 'malformed input is an error and a missing ID stays missing' \
  '\bMALFORMED:' '\bMISSING:' \
  -- "\bMALFORMED:(?!$mark$error$mark$end)" "\bMISSING:(?!$mark$absent$mark$end)"
