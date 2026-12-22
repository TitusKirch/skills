---
title: 'Coordinate the work loops from one clone'
description: 'One coordinating clone per repository holds every work-loop claim; work elsewhere runs only under a claim it holds, and two independent clones working one repository are unsupported.'
status: 'accepted'
date: '2026-12-04'
redirectFrom:
  - /adr/0057-coordinate-the-work-loops-from-one-clone
---

# ADR-0050 — Coordinate the work loops from one clone

## Context

The work loops' locks live in a clone's git common dir, so they exclude runs within that clone and its worktrees, and nothing beyond it. [ADR-0033](/adr/0033-lock-the-issue-and-the-tree-not-the-loop) and [ADR-0040](/adr/0040-never-reclaim-a-lock-and-lock-the-local-store) kept that boundary and said that across clones only the tracker lease narrows the race. That was written as an edge case. Spreading workers over several machines turns it into the ordinary case, and the loops had to say which arrangement they promise to keep single-flight.

The tracker lease was the obvious candidate for a cross-host lock. On a tracker that is a server it is visible across clones, and it is already written before any work starts; on the `local` tracker it lives in the checkout and reaches no further than the lock ([ADR-0038](/adr/0038-keep-the-local-tracker-in-one-tree-without-a-review-lease)). But the label flip and the assignee are two writes that a second reader can interleave with: both clones can read `ready`, and both can lease. Making them exclusive needs an atomic shared arbiter, which no tracker these loops use provides.

## Decision

**One coordinating clone per repository is the authority for claims.** Strict single-flight is promised for that clone, its main working tree and its linked worktrees, and it covers drains, directly invoked units and reconciles alike.

**Work may run on another machine only under a claim the coordinating clone still holds for it.** The remote run makes no claim of its own.

**Two independent clones working the same repository, on one host or several, are unsupported.** The tracker lease is not promoted to a lock. Distributed arbitration, if it is ever wanted, is a decision of its own.

## Consequences

The lock spec's boundary becomes a supported topology rather than a known gap, and a user spreading work over machines has one rule to follow. The assignee and age guards in the reconciles stay: they no longer carry a promise, but they still keep a second clone that runs anyway from losing live work.

The cost is a single point of coordination. Machines are added as workers of one clone, never as peers, and a clone that cannot reach them cannot hand them work.

## Alternatives considered

- **The tracker lease as the cross-host lock** leaves the double lease open, because neither write is a compare-and-swap.
- **One host drains a repository** is wider than it needs to be and still wrong: two clones on one host do not share locks either.
