---
title: 'Pilot a shared core for standalone skills'
description: 'Trial a versioned config resolver with an opt-in distribution and a standalone rollback.'
status: 'accepted'
date: '2026-12-19'
redirectFrom:
  - /adr/0061-pilot-a-shared-core-for-standalone-skills
---

# ADR-0054 — Pilot a shared core for standalone skills

> **Partly superseded by** [ADR-0068](/adr/0068-confirm-one-sequential-workspace-run). Workspace supervision requires Forgemap. Other external integrations remain optional.

> **Partly superseded by** [ADR-0062](/adr/0062-share-work-loop-helpers-through-the-core). The approved work-helper consumers move to a shared default with a standalone return.

> **Partly superseded by** [ADR-0063](/adr/0063-serve-shared-guidance-from-the-core). Shared variants may defer guidance prose as well as declare runtime operations. Standalone remains the rollback route.

Partly supersedes [ADR-0003](/adr/0003-mirror-shared-content-into-each-skill). Permit a deduplication dependency only for the resolver pilot. Mirroring, isolation checks, standalone assets and the cross-folder link ban continue to apply outside that exception.

Partly supersedes [ADR-0020](/adr/0020-separate-installable-alone-from-runnable-alone). Extend the installable-alone and runnable-alone distinction to the pilot’s runtime dependency. The rules for declared, checked sibling calls still apply.

## Context

At `158ef27`, 42 of 45 skills shipped copies of one config resolver. Mirroring supported single-folder installs at the cost of repeated installed bytes. Reducing duplication must preserve standalone use. Installed bytes and token use measure different costs. [Issue #580](https://github.com/TitusKirch/skills/issues/580)

## Decision

The core provides model-free operations with versioned, checkable command contracts. The pilot covers config resolution in `atomic-commit`, `issue` and `write-docs`. The mirrored resolver defines parity for layer and profile precedence, explicit `false`, provenance, unattended behaviour, errors and opt-outs. Skills own their workflows and domain instructions. Shared guidance stays mirrored. Interactive setup owns onboarding, the config lifecycle, migration, updates, diagnosis and consent. Lookups bypass setup. Recovery guidance works without the core.

Standalone stays the default through the pilot, with existing installs requiring no migration. Each pilot consumer may also be installed as an opt-in shared variant with a separately installed core. It declares an unambiguous binding in its installation scope across copied, linked, project-local and user-wide layouts. Compatibility requires every declared capability at a compatible interface version, independent of the release version.

Validate before reading config or changing state. Keep one validated core throughout the run. Stop if compatibility cannot be guaranteed, including a missing, ambiguous, incompatible or partially upgraded core. Name the unmet requirement and a repair or standalone route without exposing private values. The shared variant performs no automatic install, repair or fallback, including default substitution. Concurrent readers need no global lock. Work-loop locks and ownership still apply.

Sibling calls are optional by default and use their documented fallbacks. Require a repository sibling only when the workflow cannot do its job without it, and check it before any state change. The three queues’ worker calls, both review skills’ dependency on `implement-issue`, and `prune-adrs`’s dependency on `write-adr` met that rule at the time of this decision. External calls stay optional. The core is a runtime dependency of its adopters. [Issue #73](https://github.com/TitusKirch/skills/issues/73), [issue #168](https://github.com/TitusKirch/skills/issues/168)

## Consequences

The generated standalone distribution remains the rollback route. Expansion requires parity in all three consumers and every supported install mode, including dependency failures, opt-outs, recovery and rollback. On matched cold and warm tasks, report installed bytes, lookup count, cached and uncached input tokens, output tokens, elapsed time and correctness separately. Fewer installed bytes justify expansion if input tokens and elapsed time are no worse than standalone. Token-saving claims require measured tokens. The maintainer records an expand, adjust or stop decision, including standalone’s future if expanding. Incomplete or unfavourable evidence keeps the existing distribution.

## Alternatives considered

Mirroring alone repeats the resolver. Requiring the collection adds unrelated dependencies. Model-driven resolution adds latency and makes a deterministic operation harder to verify.
