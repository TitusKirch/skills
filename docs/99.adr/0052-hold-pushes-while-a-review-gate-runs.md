---
title: 'Hold pushes while a review gate runs'
description: 'On a shared branch the work loops share a gate lock: review gates hold it side by side, implement pushes wait for them, and a waiting push goes before the next gate.'
status: 'accepted'
date: '2026-12-06'
redirectFrom:
  - /adr/0059-hold-pushes-while-a-review-gate-runs
---

# ADR-0052 — Hold pushes while a review gate runs

## Context

[ADR-0012](/adr/0012-let-the-review-establish-green) has the review run the repo's gate itself. Where issues land directly on a shared branch it judges the combined tree, so a verdict counts only for the branch tip the gate ran on. The implement loop pushes to that same branch, and the two loops run concurrently by design. In a run with five parallel workers one review lost three full gates in a row to siblings' pushes, and reached a verdict only once nobody was pushing.

## Decision

**The two loops share a lock per shared branch.** It lives in the git common dir beside the other work-loop locks and has two sides. Any number of review gates hold it at once, each until its verdict is written. An implement push waits until no gate holds it.

**A waiting push goes before a new gate**, and its wait is bounded by the locks' stale window. Past that it pushes anyway, and the review it overtook runs its gate again.

**It applies to every push to a shared branch**, from drains and direct runs, sequential and parallel.

**The verdict rule of ADR-0012 stands.** A moved tip needs a new gate even where the push touched none of the issue's files: disjoint files do not make two changes independent.

## Consequences

A review's gate is no longer lost to a sibling in the same checkout. Implementers pay for it: finished work can wait unpublished for as long as the running gates take.

The lock paces and proves nothing. It reaches one clone, as every work-loop lock does ([ADR-0050](/adr/0050-coordinate-the-work-loops-from-one-clone)), so the review still compares the tip before its verdict. That is also why a crashed holder stops nobody here. Its record is reported and left for a human ([ADR-0040](/adr/0040-never-reclaim-a-lock-and-lock-the-local-store)), but a run goes past it, at the price of one repeated gate at most.

## Alternatives considered

- **Waves run by the queues**, implementing and reviewing in turns, had worked by hand. Direct runs belong to no queue and would not have kept to them.
- **Accepting a gate on the earlier tip** when the push touched other files gives up the combined-tree check ADR-0012 exists for.
- **Pacing only parallel drains, or behind a config key**, leaves the same collision open wherever one implement run and one review are live together.
