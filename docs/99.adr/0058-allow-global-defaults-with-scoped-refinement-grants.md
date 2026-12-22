---
title: 'Allow global defaults with scoped refinement grants'
description: 'Accept project defaults globally while keeping outward writes tied to explicit authority.'
status: 'accepted'
date: '2026-12-20'
redirectFrom:
  - /adr/0065-allow-global-defaults-with-scoped-refinement-grants
---

# ADR-0058 — Allow global defaults with scoped refinement grants

> **Partly superseded by** [ADR-0065](/adr/0065-separate-project-decisions-from-worker-selection). The coordinator selects workers for each task. Checkout trust and separate refinement permissions still apply.

## Context

Maintainers repeat settings across repositories because the global layer accepted only machine settings. For GitHub refinement this left completed proposals pending when native append was enabled and whole-body replacement had no grant. [Issue #579](https://github.com/TitusKirch/skills/issues/579)

## Decision

Accept any schema setting in the global base or a profile. Project settings are defaults below both repository base and profile values. Keep the existing precedence of personal settings and the repo-local allowlist. Expose provenance so plans identify private dependencies and config check can flag settings teammates and CI cannot reproduce.

Refinement append and replacement can each receive a global grant tied to an explicit destination. Forge scope matches the actual origin host and namespace or project. Linear binds its workspace and team, and local binds its store. A pushed repository refusal wins. Check committed evidence independently of global defaults and revalidate the destination, authorization, profile and issue revision before writing. Other approvals and author authority continue to require their committed evidence.

## Consequences

A maintainer can set a default once, while repositories retain their overrides. GitHub and GitLab report enabled append as ineffective even when a replacement succeeds. Work without an applicable grant stays pending against the original revision.

## Alternatives considered

Opening only refinement keys would leave the next shared default blocked. Treating every global value as approval would widen unrelated permissions. Scoped refinement grants solve the identified write case and keep the existing boundary for other operations.
