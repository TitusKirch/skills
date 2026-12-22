---
title: 'Check only the fast gate before a merge to dev'
description: 'A short gate keeps implementation and review moving. Slow tests and CodeQL can find faults after they reach dev, so a failed run takes priority over the next merge.'
status: 'accepted'
date: '2026-12-22'
---

# ADR-0071 — Check only the fast gate before a merge to dev

Partly supersedes [ADR-0030](/adr/0030-gate-ci-on-the-draft-state). The draft gate stands. CodeQL no longer runs on pull requests to `dev`.

## Context

Before [#811](https://github.com/TitusKirch/skills/pull/811), the gate took about 10 minutes locally and 3–4 minutes across 20 CI jobs. A few tests started thousands of programs. The work loop paid that cost once per implementation and again per review, so parallel workers waited for each other.

[ADR-0054](/adr/0054-check-a-direct-push-to-dev-after-it-lands) already accepted checking direct pushes to `dev` after they land. Pull requests still waited for the slow checks.

## Decision

**`CI / Gate` is the only required check on a ready pull request to `dev`.** It runs `pnpm verify` on the merge candidate for the reviewed head. Other checks may run. Drafts skip the gate. Marking a pull request ready starts it. Merge groups keep their separate policy.

`pnpm verify` runs lint, formatting, registry and type checks plus the fast tests. `pnpm verify:full` adds the slow tests. Both exclude `eval-*` and `ci-evidence`, which run in the eval harness. All other test files are fast unless `test/run.ts` lists them as slow. A fast file over the time limit fails CI until we speed it up or list it with a reason.

| Event                        | Always runs                   | Runs when the suite's paths match   |
| :--------------------------- | :---------------------------- | :---------------------------------- |
| Push to `dev`                | `pnpm verify:full` and CodeQL | Conformance, OpenCode, eval harness |
| Ready pull request to `main` | `pnpm verify:full` and CodeQL | Conformance, OpenCode               |

## Consequences

Reviewers can run `pnpm verify` in seconds. Anyone who changes a script runs its slow tests before opening the pull request.

A fault that only CodeQL or a slow test catches can reach `dev`. Anyone branching from `dev` before the fix inherits it. Watch the runs after each merge. **If a run on `dev` fails, fix the fault or revert the change before anything else lands.**

Newer runs can cancel older ones. Path filters can leave even the newest commit without a result for a suite. A canceled, skipped, missing or stale run never counts as a pass.

## Alternatives considered

More CI jobs would leave the 10-minute local run unchanged. Queuing full checks protected the machine but kept workers waiting. Requiring CodeQL alone would exceed the 30-second target. Dropping the remaining slow tests would leave gaps around deletions, pushes, merges, locks and config resolution.
