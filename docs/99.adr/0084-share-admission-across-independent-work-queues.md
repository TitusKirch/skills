---
title: 'Share admission across independent work queues'
description: 'Independent queues fill available capacity together. One admission decision protects scarce resources and bounds waiting across priorities.'
status: 'accepted'
date: '2027-01-02'
---

# ADR-0084 — Share admission across independent work queues

## Context

A long implementation can outlive several reviews. Waiting for the last worker in a batch wastes capacity after the first one finishes. Always picking the highest priority on refill can starve refinement indefinitely. A standalone queue and a supervisor can also see the same free place and both promise it.

## Decision

Use one admission policy for standalone queues and supervised work, including Captain. Each queue owns selection and authorization. Shared admission accounts for all occupants and reserves each group atomically before launch. Give each eligible queue that fits one turn in priority order before repeating a queue. Preserve an older group’s protected demand so smaller starts cannot keep it waiting forever.

Fill independent work by default. Reconsider waits after each grant, handoff, exit, capacity change or due wake. A handoff can establish eligibility. Only verified settlement releases capacity, including after a restart.

Keep waits local to their cause. A dependent waits for its prerequisite, competing writers for release, and protected landing for the preceding result and fresh checks. Keep exclusive checkouts and indivisible groups intact. A bounded workspace visit yields on settlement under [ADR-0068](/adr/0068-confirm-one-sequential-workspace-run). A stop or tighter grant binds its entire scope until renewed authorization.

When capacity or ownership is uncertain, hold affected starts until reconciliation. A successful provider reading without a count permits a bounded trial within verified headroom. Failed or stale readings require fresh evidence. Exhaustion requires release or reset. Throttling requires clearance and a successful recovery probe.

## Consequences

An urgent second review may wait for another queue. Operators can run a queue independently without translating concurrent limits into cumulative budgets. Coordinators must share reservation evidence and preserve uncertain owners across interruptions.

## Alternatives considered

Per-queue worker counts would duplicate policy and could overcommit a shared pool. Waiting for global idle would serialize work even when only one resource was contested.
