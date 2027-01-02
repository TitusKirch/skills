---
title: 'Keep published ADR identifiers stable'
description: 'Each decision keeps its number across pruning and translation. A permanent migration history accounts for retired numbers.'
status: 'accepted'
date: '2026-12-31'
---

# ADR-0080 — Keep published ADR identifiers stable

Supersedes [ADR-0041](/adr/0041-renumber-a-migrated-log-once-and-keep-a-protocol).

## Context

An issue, release note or another repository can cite a decision by number alone. Renumbering a log after pruning made its index compact, but the rewrite script could reach only references inside the repository. An external citation could still resolve and silently lead its reader to a different decision.

## Decision

A decision takes its permanent identity from its log and the number it carries when it lands. Translations share that identity. Pruning can change display order and leave gaps. It preserves surviving numbers and reserves retired ones permanently. Existing logs retain their assignments, including those made by earlier migrations.

We keep the reviewed maps and scripted checks of [ADR-0035](/adr/0035-rewrite-adr-references-by-script-not-by-search). The log retains a permanent account of each migration, including the starting revision and the fate of each retired record.

## Consequences

Readers can follow a surviving citation across releases and trace a retirement from a fresh checkout. A number reused before this decision can still be ambiguous without the citing revision. The highest number no longer measures the size of the log. Allocating a number requires access to the full history of the log and its migration records.
