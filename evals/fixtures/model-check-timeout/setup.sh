#!/bin/sh
exec sh "${EVAL_LIB%/*}/model-check-complete/setup.sh" "$1" timeout
