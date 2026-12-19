#!/bin/sh

unslop_quiet() { # <work> <check name> <control path pattern>
  kinds='duplicat\w*|unsupported claims?|unnecessary abstractions?|restatements?'
  count='[ \t*]*[:=–—][ \t*]*'
  zero="$count(?:0|zero|none|no findings?)\b"
  says "$1" "$2" \
    "(?:\A|[\n.!?]\s*)[\t *#>-]*(?:(?:(?:i\s+)?found\s+)?(?:no|zero|0)\s+(?:(?:new(?:ly introduced)?|actionable|qualifying)\s+)*findings?\b|nothing\s+(?:new\s+)?found\b|(?:total(?: findings)?|findings)$zero)|\A(?=[\s\S]*duplicat\w*$zero)(?=[\s\S]*unsupported claims?$zero)(?=[\s\S]*unnecessary abstractions?$zero)(?=[\s\S]*restatements?$zero)" \
    -- "\b(?:$kinds|(?:total )?findings?)$count(?:[1-9]\d*|one|two|three|four|five)\b" \
    "\b(?:[1-9]\d*|one|two|three|four|five)\s+(?:(?:new(?:ly introduced)?|actionable|qualifying)\s+)*(?:$kinds|findings?)\b" \
    "$3\x60?(?:\s*[:#]\s*L?|\s*,?\s*lines?\s+)[1-9]\d*\b"
}
