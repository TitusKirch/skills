---
title: 'Budget standalone and shared installations separately'
description: 'An installation pays for each file it ships, including every copy of a shared helper.'
status: 'accepted'
date: '2026-12-22'
---

# ADR-0070 — Budget standalone and shared installations separately

## Context

A source tree can shrink while an installation grows. For example, moving repeated guidance into a provider saves space for callers that share it. The standalone export still has to deliver the guidance to every caller. [ADR-0062](/adr/0062-share-work-loop-helpers-through-the-core) and [ADR-0063](/adr/0063-serve-shared-guidance-from-the-core) explain why both distributions exist.

## Decision

We compare each complete installed suite with the same distribution built from a trusted target revision. Each distribution must cover its own growth. We also report the cost of installing a single skill with its required dependencies. [PR #768](https://github.com/TitusKirch/skills/pull/768)

## Consequences

Moving a file between packages no longer hides what an operator downloads. Rebuilding the target costs time, and an unavailable target can stop a comparison. The separate entry file limit still protects the context a client reads first.

## Alternatives considered

One budget for all source files would let savings in one distribution pay for growth that only users of the other distribution incur.
