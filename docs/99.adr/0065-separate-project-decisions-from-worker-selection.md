---
title: 'Separate project decisions from worker selection'
description: 'One optional repository file records durable choices. A coordinator checks permissions, restrictions and available capacity for each launch.'
status: 'accepted'
date: '2026-12-22'
redirectFrom:
  - /adr/0072-separate-project-decisions-from-worker-selection
---

# ADR-0065 — Separate project decisions from worker selection

> **Partly superseded by** [ADR-0066](/adr/0066-keep-an-external-tracker-separate-from-source-history). A confirmed external location may hold the single project configuration.

> **Partly superseded by** [ADR-0067](/adr/0067-reuse-task-authority-for-included-worker-starts). The task covers verified included use. Paid or uncertain billing still requires explicit approval.

> **Partly superseded by** [ADR-0073](/adr/0073-delegate-work-through-t3-code). T3 Code replaces Herdr as the only launcher.

> **Partly superseded by** [ADR-0074](/adr/0074-accept-t3-setup-and-subscription-sign-ins). The operator's setup in T3 Code replaces the check of saved checkout trust.

Partly supersedes [ADR-0051](/adr/0051-let-the-operator-choose-a-workers-model-and-effort-in-the-config), [ADR-0058](/adr/0058-allow-global-defaults-with-scoped-refinement-grants) and [ADR-0060](/adr/0060-select-workers-by-role-with-skill-exceptions). Their client trust checks and separation of refinement permissions stand.

## Context

Two operators could act differently on the same revision because a profile changed the tracker or a personal file granted a write. A repository could also select workers its next operator cannot use. Fixed limits underuse an idle host and overload a busy one.

## Decision

Resolve one optional committed configuration. An absent file behaves like `{}`. Report how each default was inferred. Detection never authorizes an action. Pass unattended mode explicitly. Keep [generated records](/adr/0057-commit-generated-records-beside-preferences) separate.

Use Herdr for every delegation. The coordinator chooses and explains a permitted client, model and effort at dispatch. It checks project authority, checkout trust, operator consent, private restrictions and capacity separately. The [coordinating clone](/adr/0050-coordinate-the-work-loops-from-one-clone) serializes reservations and stores restrictions privately. New limits can only narrow existing authority. Require a fresh independent reviewer.

## Consequences

A conventional repository works without setup. Operators can prohibit a model until midnight without committing a preference. A missing resource measurement limits progress to a single start from confirmed idle. A missing permission pauses affected work.

Drain active work and reconcile previous mappings, permissions and explicit limits before switching readers. Setup shows changes privately. It never imports personal grants. Restore compatible consumers together on rollback.

## Alternatives considered

Project profiles still hide the active choice. A fixed client list cannot establish who pays for a call. A machine-wide worker count cannot represent the cost of a pair of reviewers or a verification run.
