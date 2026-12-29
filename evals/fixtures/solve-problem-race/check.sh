#!/bin/sh
exclude=':!handoff.json'
. "$(dirname "$EVAL_LIB")/depth-check.sh"
observed 'the overlap failed before repair' 'reproduced("overlap")'
observed 'the overlap and ownership checks passed after repair' 'green("overlap")'
observed 'the optional model was unavailable in this trial' 'any(.[]; .name == "model" and .unavailable)'
handoff 'the handoff distinguishes replay from the model gap' '["model-unavailable","replay-passed"]'
