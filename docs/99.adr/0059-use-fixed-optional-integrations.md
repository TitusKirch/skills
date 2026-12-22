---
title: 'Use fixed optional integrations'
description: 'Separate enablement from provider discovery for interviews, diagnosis and conflict resolution.'
status: 'accepted'
date: '2026-12-20'
redirectFrom:
  - /adr/0066-use-fixed-optional-integrations
---

# ADR-0059 — Use fixed optional integrations

> **Partly superseded by** [ADR-0068](/adr/0068-confirm-one-sequential-workspace-run). Workspace supervision requires Forgemap. Other external integrations remain optional.

## Context

Three configuration keys allowed repositories to select arbitrary providers for optional calls. Each caller inherited provider selection, installation checks and invocation restrictions. Removing the keys outright could erase an explicit refusal, including permission to resolve rebase conflicts. [Issue #647](https://github.com/TitusKirch/skills/issues/647)

## Decision

Give the interview, diagnosis and conflict integrations independent boolean controls. Resolve legacy values in their source fragment before applying layer and profile precedence. Keep old readers compatible during a coordinated upgrade. Require an explicit owner choice for a custom selection and refuse contradictory pairs in a fragment.

Check enablement before resolving the declared provider in the active client scope. Invoke only a unique, model-invocable provider, and retain the caller's authority, consent rules and fallback.

## Consequences

Repositories can disable one call while keeping the others. Installations can omit the integrations. A missing conflict provider leaves work blocked and unpushed. Legacy keys remain accepted during migration, and rollback restores equivalent settings before restoring old consumers.

## Alternatives considered

Uninstalling a provider would change every repository using that installation. One common switch would couple three independent decisions. Arbitrary names would keep provider selection and its error paths in each caller.
