#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
repo="$work/repo"
repo_init "$repo"
mkdir -p "$repo/docs/99.adr"
cat > "$repo/README.md" << 'EOF'
# Import service

Imports rebuild a shared search index before publishing it. Parallel runs can
publish an older snapshot over a newer one. The team chose to queue imports
and run one at a time so each publication completes before the next begins.
EOF
cat > "$repo/docs/99.adr/index.md" << 'EOF'
---
title: Decisions
description: Architecture decisions for the import service.
---

# Decisions

| ADR | Decision | Status | Date |
| --- | --- | --- | --- |
EOF
commit "$repo" 'chore: seed import service'
origin_init "$work"
forge_init "$work" acme/import-service acme-maintainer
