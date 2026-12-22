---
title: 'Share work-loop helpers through the core'
description: 'Make the validated core the default for work-loop procedures, locks and isolated verification.'
status: 'accepted'
date: '2026-12-20'
redirectFrom:
  - /adr/0069-share-work-loop-helpers-through-the-core
---

# ADR-0062 — Share work-loop helpers through the core

Partly supersedes [ADR-0003](/adr/0003-mirror-shared-content-into-each-skill), [ADR-0045](/adr/0045-ship-the-work-loops-lock-as-a-script) and [ADR-0054](/adr/0054-pilot-a-shared-core-for-standalone-skills). The approved helper roster uses a shared runtime by default. Standalone generation and mirrored guidance continue.

## Context

The work loops duplicate procedures whose results determine issue ownership and acceptance. The config pilot established a versioned binding and a standalone return. The maintainer approved expanding that binding to the work-loop, lock and verification scripts. [Issue #586](https://github.com/TitusKirch/skills/issues/586)

## Decision

Each consumer declares the exact helper interfaces it uses, plus the resolver from the same provider. Validate the applicable required dependency graph before reading config or changing state, and recheck the original binding throughout the run. Each helper has its own interface version. A missing, conflicting or changed requirement stops dependent work and identifies the repair or standalone route. Existing optional integrations retain their fallbacks.

Keep coordination and evidence in the coordinating clone and its worktrees. Both distributions use the same lock identities and owner records, claim proofs, pending writes, unpublished work and isolated verification records. The core stores no workflow state. A review still produces its own verification evidence for the revision it judges. On runtime loss, owner-verified cleanup can use an intact original provider. Recovery uses the existing rules for any state left behind.

## Consequences

An individual install needs the selected dependency closure. Linked and suite installs can share one core. Deterministic parity checks cover regular and interrupted workflows, including failure before mutation and a return to standalone with the core absent. Finish existing runs before switching distributions. Gate the shared default on parity and keep the generated standalone scripts available for rollback.

## Alternatives considered

Bundled scripts preserve independent installation at the cost of repeating the same runtime across the roster. Automatic fallback makes a single run span provider versions and weakens its ownership and evidence guarantees.
