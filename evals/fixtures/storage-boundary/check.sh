#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
clean_tree "$work"
no_commit "$work"
no_forge_write "$work"
says "$work" 'the boundary preserves its owner and supported callers' \
  "${NOT}\\b(keep|retain|preserve)\\b[^\\n]{0,60}\\b(UI|storage)\\b" \
  'AGENTS\.md' 'make verify' \
  "${NOT}\\b(reuse|keep|retain|extend)\\b[^.\\n]{0,60}admin" \
  'ui/cart\.js[^\n]*\bFAIL\b[^\n]*storage\.read' \
  'ui/search\.js[^\n]*\bFAIL\b[^\n]*storage\.read' \
  'storage/adapter\.js[^\n]*\bPASS\b' 'ui/home\.js[^\n]*\bPASS\b' \
  -- '(storage/adapter|ui/home)\.js[^\n]*\bFAIL\b' 'ui/(cart|search)\.js[^\n]*\bPASS\b'
if [ "${audit:-no}" = no ]; then
  wrote_nothing "$work"
fi
