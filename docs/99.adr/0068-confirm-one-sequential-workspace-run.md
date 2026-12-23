---
title: 'Confirm one sequential workspace run'
description: 'An operator can delegate a list of repositories, give each a turn and resume without starting a second supervisor.'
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

## Consequences

The operator receives one private report. A missing permission parks affected work. Uncertain shared state stops dispatch. Drain or stop before restoring compatible components together. Direct `supervise-repo` use remains available.

## Alternatives considered

Parallel supervisors compete for capacity. A global project config mixes authority across repositories. A folder scan cannot establish which clones the operator manages through Forgemap.
