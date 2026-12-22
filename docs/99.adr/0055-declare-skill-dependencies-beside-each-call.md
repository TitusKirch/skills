---
title: 'Declare skill dependencies beside each call'
description: 'Generate portable dependency declarations and validate the selected workflow before it changes state.'
status: 'accepted'
date: '2026-12-19'
redirectFrom:
  - /adr/0062-declare-skill-dependencies-beside-each-call
---

# ADR-0055 — Declare skill dependencies beside each call

## Context

[ADR-0020](/adr/0020-separate-installable-alone-from-runnable-alone) lets a workflow require a sibling when delegation is essential. [ADR-0054](/adr/0054-pilot-a-shared-core-for-standalone-skills) adds compatible interfaces for shared core capabilities. Individual installs need the same dependency rules across clients. [Issue #581](https://github.com/TitusKirch/skills/issues/581)

## Decision

Declare each call beside its stop or fallback in the skill's prose. Generate a machine-readable declaration in every shipped skill folder from those call sites and the bundled capabilities. The repository gate checks that the installed declaration still follows its source.

Before any mutation, resolve the selected workflow's applicable required graph in its installation scope. One identifiable provider satisfies a binding, including when several links resolve to that provider. Competing providers, incomplete installations and required cycles stop the affected workflow. Core requirements use integer interface versions. Required siblings bind by name and presence. Standalone consumers bind to their bundled core capability.

An enabled optional call applies the same checks to its branch and uses the caller's fallback when the branch is unusable. Explicit opt-outs take precedence. Keep the resolved providers for the active run and check for replacement before dependent actions.

## Consequences

Each copied or linked folder carries its dependency declaration. Validation can report a failed chain without reading private config, acquiring a lock or changing an installation. Setup and repair remain separate workflows.

## Alternatives considered

An independent manifest would require maintainers to update the same dependency twice. Client-specific frontmatter would require a separate interpretation on each supported client. A repository-wide availability check could stop an unrelated standalone workflow.
