#!/bin/sh
exec sh "${EVAL_LIB%/*}/recover-ci-regression/check.sh" "$1" unreadable
