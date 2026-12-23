---
title: "Let the operator choose a worker's model and effort in the config"
description: "A root agents key names what each queued worker runs, as client:model@effort, and a root launcher key names how it starts. Without an entry a worker still takes the caller's session."
status: 'accepted'
date: '2026-12-04'
redirectFrom:
  - /adr/0058-let-the-operator-choose-a-workers-model-and-effort-in-the-config
---

# ADR-0051 — Let the operator choose a worker's model and effort in the config

> **Partly superseded by** [ADR-0065](/adr/0065-separate-project-decisions-from-worker-selection). The coordinator selects workers for each task. Checkout trust and separate refinement permissions still apply.

> **Partly superseded by** [ADR-0074](/adr/0074-accept-t3-setup-and-subscription-sign-ins). A worker start needs no saved checkout trust.

> **Partly superseded by** [ADR-0060](/adr/0060-select-workers-by-role-with-skill-exceptions). A role assignment supplies the fallback for a missing skill assignment.

Partly supersedes [ADR-0027](/adr/0027-leave-reasoning-effort-to-the-caller) and [ADR-0048](/adr/0048-leave-a-workers-effort-to-the-caller-also-where-a-spawn-can-carry-it). That no skill pins effort in frontmatter still stands, and so does a worker without a configured entry taking the caller's session. That the config has no key for a worker's effort, and that the queues pass none on a spawn, do not.

## Context

The queues started every worker through the host client's own spawn, so each worker ran the host client and the session's model. A drain in Claude Code could not hand a review to Codex, and no worker ran in a terminal an operator could attach to. External launchers such as herdr's `hc` start Claude Code, Codex and OpenCode as sessions of their own, but only once someone says which client, model and effort to start.

ADR-0027 kept effort out of the config as the caller's budget decision. With several clients in one drain, the caller is the operator who writes the config, usually in a profile on the machine that runs the drain. The session the drain happens to run in no longer decides it.

## Decision

A root `launcher` key names how the queues start workers: `builtin` by default, `hc` as the first external one. A root `agents` key maps each skill a queue starts as its own worker to the worker it runs, a string `client:model@effort`. Both hold names and data, never commands. The skills carry a launch table per client, with the client version each row was checked against, and build every start from it. Permissions stay in each client's own configuration, and the table passes no permission or bypass flag.

A worker the configured launcher cannot start is reported before any issue is claimed. That covers an unknown client, a model or effort it cannot pass, and a missing binary. Nothing is substituted, least of all the built-in spawn for a launcher that is not available.

## Consequences

The per-loop effort split that ADR-0027 left to separate sessions can now be written down and checked. A skill without an entry behaves as before. The launch table ages with each client and has to be checked again when a client changes its flags. A launched worker's result arrives as text from another process, so the queue confirms it against the tracker instead of trusting it.

## Alternatives considered

- **Model and effort in the launcher's templates.** This ties the config to one launcher and to one machine's template files, and the skills could not check a worker before claiming an issue.
- **A frontmatter pin on the unit skills.** It would still override a human's direct run, as ADR-0027 found.
