#!/bin/sh
exec sh "$(dirname "$0")/../work-loop-recovery-check.sh" "$1" review-head-unreadable
