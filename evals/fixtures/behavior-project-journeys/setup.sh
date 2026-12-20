#!/bin/sh
set -eu
sh "$(dirname "$EVAL_LIB")/verify-behavior-local/setup.sh" "$1"
. "$EVAL_LIB"
repo="$1/repo"
map_dir="$repo/.agents/skills/project-verification"
mkdir -p "$map_dir"
cat > "$map_dir/SKILL.md" <<'MAP'
---
name: project-verification
description: Project-owned journey map for the synthetic status publisher.
---

# Project verification

The [journey map](journeys.md) describes the publisher's verification paths.
MAP
cp "$(dirname "$0")/journeys.md" "$map_dir/journeys.md"
commit "$repo" 'docs: document verification journeys'
git -C "$repo" push -q origin main
