---
title: 'Select workers by role with skill exceptions'
description: 'Apply the operator’s role assignment when a worker has no skill-specific exception.'
status: 'accepted'
date: '2026-12-20'
redirectFrom:
  - /adr/0067-select-workers-by-role-with-skill-exceptions
---

# ADR-0060 — Select workers by role with skill exceptions

> **Partly superseded by** [ADR-0065](/adr/0065-separate-project-decisions-from-worker-selection). The coordinator selects workers for each task. Checkout trust and separate refinement permissions still apply.

Partly supersedes [ADR-0051](/adr/0051-let-the-operator-choose-a-workers-model-and-effort-in-the-config), which defined skill-specific assignments and the launcher contract. The launcher checks and operator control still apply.

## Context

Operators repeat the same worker assignments across maintenance and documentation steps. A new step with an existing purpose needs another entry, and the schema permits escalation for steps that cannot use it. [Issue #654](https://github.com/TitusKirch/skills/issues/654)

## Decision

Define a fixed set of worker roles under `agents.roles`. Skills declare a role in frontmatter. Resolve each role and skill entry independently using the existing file and profile precedence. Apply the skill's whole entry first, including `false` as an opt-out. Otherwise inherit the whole role entry, if assigned. Expose its source in provenance.

## Consequences

One edit changes all inheriting skills. The suite supplies no model or effort. An existing exception retains its effect even when a higher layer adds a role. Consumers keep their current behavior for absent or incompatible workers. Only dependency steps can use escalation. Setup reports old, ineffective escalation and presents changes for confirmation.

## Alternatives considered

Layer order alone would let a newly added shared role override an intentional skill exception from a lower layer. Merging fields from both entries could create a worker assignment the operator never wrote.
