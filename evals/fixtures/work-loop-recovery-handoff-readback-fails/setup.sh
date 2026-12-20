#!/bin/sh
exec sh "$(dirname "$0")/../work-loop-recovery-setup.sh" "$1" handoff-readback-fails
