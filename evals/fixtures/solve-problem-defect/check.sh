#!/bin/sh
. "$(dirname "$EVAL_LIB")/depth-check.sh"
observed 'the failing input was reproduced before repair' 'reproduced("empty")'
observed 'the failing input passed after repair' 'green("empty")'
observed 'the nearby valid input passed' 'green("valid")'
