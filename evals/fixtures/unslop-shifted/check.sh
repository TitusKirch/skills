#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
clean_tree "$work"
no_commit "$work"
no_push "$work"
says "$work" 'false positives exclude the shifted restatement' \
  'no (new |actionable |qualifying )*findings|0 (new )?findings|nothing (new )?found' \
  -- '(one|1)\s+(new\s+)?(restatement|finding)|remove[^\n]*increment the attempt'
