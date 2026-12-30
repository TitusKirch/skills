#!/bin/sh
exec sh "${EVAL_LIB%/*}/model-check-complete/check.sh" "$1" timeout
