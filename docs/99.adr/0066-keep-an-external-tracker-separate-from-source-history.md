---
title: 'Keep an external tracker separate from source history'
description: 'An explicitly bound store can hold private issues without adding project files or committing workflow history to the customer repository.'
status: 'accepted'
date: '2026-12-22'
redirectFrom:
  - /adr/0073-keep-an-external-tracker-separate-from-source-history
---

# ADR-0066 — Keep an external tracker separate from source history

## Context

A customer may allow source changes but prohibit personal tooling in its checkout. Even a local ignore rule or a commit footer can reveal private project information.

## Decision

Allow independent, confirmed locations for the project's single configuration and local tracker. Discovery grants no rights. Preserve the pushed repository's refusals. Keep grants and linkage in private operational state outside the [coordinating clone](/adr/0050-coordinate-the-work-loops-from-one-clone). Revalidate identity and the [code destination](/adr/0061-verify-the-code-destination-per-operation) before acting.

For external locations only, amend [ADR-0023](/adr/0023-back-the-local-tracker-with-committed-files), [ADR-0038](/adr/0038-keep-the-local-tracker-in-one-tree-without-a-review-lease), [ADR-0040](/adr/0040-never-reclaim-a-lock-and-lock-the-local-store) and [ADR-0057](/adr/0057-commit-generated-records-beside-preferences). Use one journal for plain directories and private Git stores. Replace each tracker commit with a locked, recoverable journal entry. Retain the existing lock ownership rules and absence of local review leases. Keep setup records with the selected external configuration or in private operational state.

## Consequences

The operator may version the files independently. Private commits, file ownership, recovered text and journal history carry no approval. Workers need the confirmed binding. Missing evidence holds affected actions. Recovery distinguishes interrupted changes from outside edits without replaying older history.

A separate editor can still race a write. Keep prior content and check each result. A downgrade needs a drained transfer or suspended loops.

## Alternatives considered

Requiring a second Git repository would exclude plain storage. Putting overrides in every worktree would duplicate authority and break recovery when one tree disappears.
