---
title: 'Separate review acceptance from delivery authority'
description: 'An independent verdict covers one revision. The operator chooses whether the task can deliver it.'
status: 'accepted'
date: '2026-12-22'
---

# ADR-0079 — Separate review acceptance from delivery authority

Partly supersedes [ADR-0001](/adr/0001-split-the-work-loop-in-two). The independent reviewer needs the approved scope and the reviewed revision as well as the lifecycle label.

## Context

A label can survive a force push, an edit to the brief or a change to the integration branch. A coordinator resuming an accepted issue needs to establish what the reviewer saw and whether the operator asked for delivery. [ADR-0018](/adr/0018-split-ai-accepted-from-shipped) distinguishes acceptance from shipment.

## Decision

We bind an independent verdict to the approved revision of the brief and the exact code under review. The operator authorizes delivery separately for a bounded task. The coordinator checks the current integration candidate and confirms the outcome with the forge. [PR #775](https://github.com/TitusKirch/skills/pull/775) and [PR #821](https://github.com/TitusKirch/skills/pull/821)

## Consequences

One instruction can cover several protected merges. The coordinator has to retain the grant across interruptions and reconcile each submission. A queue can accept a submission that never merges, so delivery can remain unresolved after a successful review.

## Alternatives considered

Using the acceptance label as permission to merge would turn a reviewer’s judgment about code into authority over a branch. Requiring a new instruction for each merge would also interrupt a task with explicit delivery scope.
