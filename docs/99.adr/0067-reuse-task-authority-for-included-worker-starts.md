---
title: 'Reuse task authority for included worker starts'
description: 'An operator can delegate a whole run without authorizing spending or being asked again at every review.'
status: 'accepted'
date: '2026-12-22'
redirectFrom:
  - /adr/0074-reuse-task-authority-for-included-worker-starts
---

# ADR-0067 — Reuse task authority for included worker starts

> **Partly superseded by** [ADR-0074](/adr/0074-accept-t3-setup-and-subscription-sign-ins). A plain subscription sign-in replaces proof of included use, setup in T3 Code replaces saved trust, and an approval stays in the run's private assignments.

Partly supersedes [ADR-0065](/adr/0065-separate-project-decisions-from-worker-selection) on operator consent. Its requirements for checkout trust, worker selection, capacity and independent review stand.

## Context

A coordinator can lose sight of an earlier instruction after a handoff. Asking at each launch interrupts a backlog. Treating an installed client as proof of permission can charge the operator or extend an assignment to an unauthorized issue.

## Decision

Use the operator's original task and later restrictions to determine whether delegation covers the proposed issue and purpose. A whole backlog includes additions. An explicit list stays bounded. Recheck that decision privately through the verified parent, including after a restart.

Verified included use requires no provider prompt, even on first use or after switching clients. Check the actual route before every launch. Paid or unknown billing needs explicit approval. A restriction, refusal, expiry or revocation takes precedence. The guard can deny a launch and stores no consent.

## Consequences

Covered work continues through nested queues, retries and fresh independent reviews. No authority follows a different run. Missing proof or a request outside scope leads to one question for equivalent gaps or a hold on dependent work unattended. Tracker changes and merges still need their own authority.

## Alternatives considered

A project allowlist exposes operator preferences and outlives the task. A separate grant per provider creates repeated prompts without proving how the next start will be billed.
