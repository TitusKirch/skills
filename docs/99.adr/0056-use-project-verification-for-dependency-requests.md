---
title: 'Use project verification for dependency requests'
description: 'Run the full project gate for dependency changes and preserve additional checks during migration.'
status: 'accepted'
date: '2026-12-19'
redirectFrom:
  - /adr/0063-use-project-verification-for-dependency-requests
---

# ADR-0056 — Use project verification for dependency requests

Partly supersedes [ADR-0011](/adr/0011-mirror-the-check-command-contract).

## Context

Dependency requests can change the installed versions that every project check relies on. ADR-0011 allowed `mergeDeps.verify` to replace the shared check. An override can drift from the project's gate, while deleting one without inspecting it can lose a required audit. [Issue #652](https://github.com/TitusKirch/skills/issues/652)

## Decision

Dependency requests run root `verify` or the shared detected command on the exact candidate head. The runner installs that head's frozen lockfile and carries the effective `verifyRefs`. A distinct legacy command runs afterward in the same isolated environment. A project check must be established and every required check must pass for local verification to be green.

`mergeDeps.verify` remains schema-valid during migration. Only exact equivalence to explicit root `verify` across affected configurations permits proposing its removal as redundant. A maintainer can fold a distinct check into the shared gate or explicitly retire it.

## Consequences

A project with a narrow legacy command also runs its full gate on dependency changes. Checks folded into root `verify` run for implementation and full review too. Merge permission and the requirement for fresh forge evidence still apply to each assessed head.

## Alternatives considered

Keeping an independent override allows dependency changes to miss project checks. Removing the legacy key immediately risks discarding coverage before the maintainer can migrate it.
