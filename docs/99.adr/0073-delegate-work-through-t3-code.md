---
title: 'Delegate work through T3 Code'
description: 'T3 Code is the only launcher for workers. Each start needs a checked assignment and a receipt before the worker acts.'
status: 'accepted'
date: '2026-12-23'
---

# ADR-0073 — Delegate work through T3 Code

> **Partly superseded by** [ADR-0074](/adr/0074-accept-t3-setup-and-subscription-sign-ins). Setup in T3 Code and the sign-in replace the separate trust and billing proof.

Partly supersedes [ADR-0065](/adr/0065-separate-project-decisions-from-worker-selection), [ADR-0068](/adr/0068-confirm-one-sequential-workspace-run) and [ADR-0069](/adr/0069-recover-locks-after-a-witnessed-worker-exit).

## Context

Workers in other terminals gave the coordinator no trustworthy parent, no structured result and no signal when they finished. The skills rebuilt all three from terminal addresses, screen text and short waits, and each client needed its own repairs. T3 Code records who started whom, stores messages and wakes the parent.

We checked T3 Code 0.1.17 with real Claude and Codex workers. Nested starts work, but only in the coordinator's own project. A child can work in another clone without loading its instructions. Scheduled wakes survive Stop and cancellation. Cancelling ends every command of a Claude worker, but not of a Codex worker. Login state alone proves no billing route, and nobody tested an untrusted launch directory. Codex logs move to an archive. A coordinator can stay in its turn when scheduling fails. We accept without a test that a server restart may lose wakes.

## Decision

We will start every delegated worker through T3 Code's delegation tool and support no second launcher. Work in the current session still needs none.

- **Two keys per start.** The coordinator records a checked assignment and a receipt. The worker accepts both before it claims or writes anything. A lost reply holds the item until someone knows what started.
- **Identity is not authority.** T3 Code proves parentage. Task authority, restrictions, trust and billing keep their own checks.
- **Completion wakes the coordinator.** A scheduled wake only refreshes ownership and reports. After the operator stops a run, nothing starts until the operator speaks.
- **Workers inherit the permission mode.** Outward actions still need their own authority.
- **A finished turn is not an exit,** because a thread can wake again. Early lock recovery stays off until cancellation is proven to end every process of that client.
- **Supervisors are ordinary workers.** They start in the coordinator's project, enter the assigned clone and follow its instructions and restrictions. Stopping the workspace run stops them.

## Consequences

Coordinators spend no turns on waiting, and results no longer depend on how a client draws its screen. Delegation does not work outside T3 Code, and its tool changes can break it. A crashed owner can block its issue for the full stale window. Full access removes the client as a second barrier, so reviews compare the tree before publishing. Old and new helpers must not be mixed.

## Alternatives considered

- **Both launchers.** Two sets of identity, waiting and recovery rules.
- **T3 Code's command line.** It starts top-level threads without a parent.
- **Provider subagents.** They cannot cross providers.
- **T3 Workflows.** A script would decide what runs next, which the main agent does.
