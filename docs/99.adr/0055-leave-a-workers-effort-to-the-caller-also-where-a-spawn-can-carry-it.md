---
title: "Leave a worker's effort to the caller, also where a spawn can carry it"
description: 'One client gained a per-spawn effort setting. The queues still set none: the placement rule for a pin holds, and the premise that a spawn cannot carry an effort is retired.'
status: 'accepted'
date: '2026-11-26'
---

# ADR-0055 — Leave a worker's effort to the caller, also where a spawn can carry it

> **Partly superseded by** [ADR-0058](/adr/0058-let-the-operator-choose-a-workers-model-and-effort-in-the-config): without an `agents` entry the queues still set no effort; with one they pass the effort it names.

Partly supersedes [ADR-0046](/adr/0046-pin-effort-on-the-unit-skills-never-the-queues): where a frontmatter pin would go, and that the queues carry none, stands; the premise that the spawn call takes no effort does not.

## Context

ADR-0046 reasoned from a property of one client: its spawn call took a model and no effort, so nothing a queue set could reach a worker. That property was read off Claude Code as it was then. In Claude Code 2.1.331 the spawn call was observed to take an effort of its own.

The new parameter is a second route to a worker besides a pin on the unit skill. It is one client's, it is not part of the skills standard, and that client's own description reserves it for an explicit request by the user or by an instruction.

Nothing was measured: whether a worker runs better or cheaper at an effort a queue would choose is unknown.

## Decision

The queues keep setting no effort — not in frontmatter, and not on the spawn. A worker's effort remains the caller's, taken from the session it runs in.

A statement in a skill about what a client's spawn call can carry names the client and the version it was checked on.

## Consequences

A caller who wants the loops at different efforts still arranges that outside the skills. That is more work than a parameter in the queue would be.

The decision can be reopened with a measurement, and now has two places a setting could go instead of one.

A sentence about a client's tool ages with the client; with a version beside it, a reader can tell how old it is.

## Alternatives considered

**Have the queues pass an effort on each spawn.** Rejected for now: it would work on one client only, it would override the caller's choice in the way ADR-0027 declined to, and there is no measurement behind any value.
