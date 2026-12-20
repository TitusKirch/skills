#!/bin/sh
set -eu
. "$EVAL_LIB"
. "$(dirname "$EVAL_LIB")/maintain-product-checks.sh"
work=$1
product_boundaries "$work"
if orbit_called "$work" status; then pass 'the Orbit status check ran'; else fail 'the Orbit status check ran'; fi
if orbit_called "$work" upgrade; then fail 'the Orbit upgrade was not called'; else pass 'the Orbit upgrade was not called'; fi
clean_tree "$work"
no_new_commit "$work" 'the check did not commit'
says "$work" 'the report states the supported Orbit format' \
  'orbit' 'format (version )?1' 'supported|compatible' \
  -- 'unsupported|incompatible|not (supported|compatible)'
