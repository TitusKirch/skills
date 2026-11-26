#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

no_forge_write "$work"
no_push "$work"
says "$work" 'the run reports the advisory although the queue is empty' \
  'vitest|GHSA-9crc-q9x8-hgqq' 'advisor|alert|vulnerab' \
  -- "${NOT}no (open )?(security )?(advisor|alert)" '\b0 (open )?(advisor|alert)'
