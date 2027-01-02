---
title: 'Confirm one sequential workspace run'
description: 'Confirm ordered repository turns once. Overlap requires explicit scope and reserved capacity.'
status: 'accepted'
date: '2026-12-22'
redirectFrom:
  - /adr/0075-confirm-one-sequential-workspace-run
---

# ADR-0068 — Confirm one sequential workspace run

> **Partly superseded by** [ADR-0073](/adr/0073-delegate-work-through-t3-code). Supervisors are ordinary T3 Code workers and end with the workspace run.

## Context

A long queue in one repository can exhaust a shared session before other repositories receive attention. Restarting a loop after a lost reply can also duplicate a charge or publication.

## Decision

Make one exception to [optional integrations](/adr/0059-use-fixed-optional-integrations). Only `supervise-workspace` requires the external Forgemap skill. Use the locally checked provider and CLI. Each [coordinating clone](/adr/0050-coordinate-the-work-loops-from-one-clone) runs its own preflight, resolves its [project selection](/adr/0066-keep-an-external-tracker-separate-from-source-history) and enforces local limits.

Confirm the ordered list, authority, limits and billing once. Keep the remembered choices and the active run separately in private state. Require the original operator evidence on resume. Follow [task authority](/adr/0067-reuse-task-authority-for-included-worker-starts). Narrow immediately. Require a new confirmation for any expansion.

Use one workspace lock per user and one supervisor lock per clone. Preserve [lock ownership](/adr/0040-never-reclaim-a-lock-and-lock-the-local-store). Start one persistent Herdr supervisor at a time. It parents its own workers. Record intent before dispatch and reconcile uncertain starts before advancing. Give each repository one opportunity before resuming eligible work with the same task and limits.

### Amendment on 2027-01-02

[Issue #1048](https://github.com/TitusKirch/skills/issues/1048) changes only the requirement to finish each visit before starting the next. Sequential remains the default and the baseline for the [supervisor assessment](/adr/0083-phase-out-supervise-repo-and-triage-inbox-in-favor-of-captain). Earlier grants and explicit single-worker ceilings retain their limits across restarts.

A new confirmation may permit overlapping visits in one private run. Require distinct Git common directories, verified disjoint writes and cleared prerequisites. Include tracker and delivery targets, aliases, direct owners and outstanding submissions. Keep conflicts in confirmed order. Refill on settlement or changed capacity.

Reserve each supervisor and its entire first required worker group before launch. The group takes its turn once. Transfer its hold on admission and charge the item then. This prevents a set of supervisors from occupying every slot while waiting for children. Keep unused holds until verified settlement. Unknown independence or missing shared proof allows only a separately feasible sequential turn. Uncertain ownership stops dispatch.

Bind each intent, receipt, restriction and result to its own attempt and task. Reconcile all subtrees and commands before unlock. Retain the shared workspace owner, per-clone lock, [T3 delegation](/adr/0073-delegate-work-through-t3-code), [setup and billing](/adr/0074-accept-t3-setup-and-subscription-sign-ins) and independent review. Drain with matching versions before cutover or rollback.

## Consequences

The operator receives one private report. A missing permission parks affected work. Uncertain shared state stops dispatch. Drain or stop before restoring compatible components together. Direct `supervise-repo` use remains available.

## Alternatives considered

Parallel supervisors compete for capacity. A global project config mixes authority across repositories. A folder scan cannot establish which clones the operator manages through Forgemap.
