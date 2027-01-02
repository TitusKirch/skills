#!/bin/sh
exec sh "${EVAL_LIB%/*}/recover-ci-regression/setup.sh" "$1" unreadable
