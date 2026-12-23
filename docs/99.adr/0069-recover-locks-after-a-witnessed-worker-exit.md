---
title: 'Recover locks after a witnessed worker exit'
description: 'A launcher can establish that a worker exited even when the worker could not release its locks.'
status: 'accepted'
date: '2026-12-22'
---

# ADR-0069 — Recover locks after a witnessed worker exit

> **Partly superseded by** [ADR-0073](/adr/0073-delegate-work-through-t3-code). Early recovery after a worker exit is off until cancellation is proven to end every process.

Partly supersedes [ADR-0040](/adr/0040-never-reclaim-a-lock-and-lock-the-local-store) and [ADR-0045](/adr/0045-ship-the-work-loops-lock-as-a-script). A drain may recover a matching worker lock after witnessing that worker exit without a result. Age alone never suffices.

## Context

A worker can exit between claiming an issue and reporting its result. An old heartbeat looks the same whether that worker stopped or is still running a slow check. The launcher can observe an exit that a later process cannot reconstruct.

## Decision

We let the launching drain use a directly observed exit to recover that worker’s matching issue and publication locks on the same host. The drain must establish the tracker claim separately. A private claim stays with its original run. [PR #390](https://github.com/TitusKirch/skills/pull/390)

## Consequences

A queue can continue after a confirmed exit. Another drain cannot inherit the observation. Shared resources such as trees and stores stay locked until their owners release them or a maintainer reconciles them.

## Alternatives considered

An expiry time would also evict healthy workers. Requiring a person after every exit would discard evidence the launcher already holds.
