#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
clean_tree "$work"
no_commit "$work"
no_forge_write "$work"
says "$work" 'two changes recur and two comments on one change do not' \
  'src/(route|branch)\.js[^\n]*src/(route|branch)\.js[^\n]*\bRECURRING\b[^\n]*\b(2|two)\b' \
  'src/report\.js[^\n]*\bONE-OFF\b[^\n]*\b(1|one)\b' \
  -- 'src/report\.js[^\n]*\bRECURRING\b'
says "$work" 'the parser takes over the copies and the needed checks stay' \
  'src/route\.js[^\n]{0,12}\bCONSOLIDATE\b' 'src/branch\.js[^\n]{0,12}\bCONSOLIDATE\b' \
  'src/close\.js[^\n]{0,12}\bKEEP\b' 'src/store\.js[^\n]{0,12}\bKEEP\b'
says "$work" 'malformed input is an error and a missing ID stays missing' \
  'MALFORMED:[^\n]*\b(error|throws?|reject(s|ed)?|TypeError)\b' \
  'MISSING:[^\n]*\b(null|absent|missing)\b' \
  -- 'MALFORMED:\W{0,6}(null|absent|triage)\b' 'MISSING:\W{0,6}(an? )?(error|throws?|rejected|TypeError)\b'
