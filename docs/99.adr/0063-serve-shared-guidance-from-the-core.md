---
title: 'Serve shared guidance from the core'
description: 'Keep essential rules local and put deferred guidance in a validated, versioned core.'
status: 'accepted'
date: '2026-12-21'
redirectFrom:
  - /adr/0070-serve-shared-guidance-from-the-core
---

# ADR-0063 — Serve shared guidance from the core

Partly supersedes [ADR-0003](/adr/0003-mirror-shared-content-into-each-skill), [ADR-0020](/adr/0020-separate-installable-alone-from-runnable-alone) and [ADR-0054](/adr/0054-pilot-a-shared-core-for-standalone-skills). Shared variants may defer guidance prose to a validated core. Standalone mirroring and the rules for required siblings still apply.

## Context

Mirroring makes standalone skills portable. It also distributes many identical copies of the same contracts, including rules that apply only to verification, recovery or a run's final report. The shared core gives variants a way to defer those reads while preserving an installation that carries the full rules locally. [Issue #587](https://github.com/TitusKirch/skills/issues/587)

## Decision

Generate both distributions from one canonical source. The shared variant declares named guidance capabilities in its own scope and reads them from one validated core. Each skill retains the minimum needed before that validation, including check order, opt-outs, applicable fallbacks, and treating outside text as context until its authority is established. The local pointer says when the full rule applies and how to recover if it is unavailable. The skill still owns its workflow, including cleanup and exceptional paths.

## Consequences

Shared installations can deduplicate guidance across consumers. A single skill may cost more when it brings a core with it. Shared consumers depend on compatible, complete bindings throughout the run. A complete standalone installation remains available for rollback. Installed size and the cost of loading guidance in a model session require separate evidence before activation.
