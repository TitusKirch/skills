---
title: 'Accept T3 Code setup and subscription sign-ins for worker starts'
description: 'Setting up a project in T3 Code and a plain subscription sign-in are enough to start workers. Extra cost needs one approval per run.'
status: 'accepted'
date: '2026-12-23'
---

# ADR-0074 — Accept T3 Code setup and subscription sign-ins for worker starts

Partly supersedes [ADR-0051](/adr/0051-let-the-operator-choose-a-workers-model-and-effort-in-the-config), [ADR-0065](/adr/0065-separate-project-decisions-from-worker-selection), [ADR-0067](/adr/0067-reuse-task-authority-for-included-worker-starts) and [ADR-0073](/adr/0073-delegate-work-through-t3-code).

## Context

Each start needed a saved client trust entry and proof of included capacity. Neither can be had reliably. An operator who sets up a project in T3 Code has already chosen it, and no client reports whether paid credits are enabled.

We checked T3 Code 0.1.17, Claude Code 2.1.356 and codex-cli 0.179.0. Both clients started and finished without a saved trust entry in every permission mode, except that Codex waits for approvals under `approval-required`. T3 Code records whether a person, an agent or the system created a thread, and from where. `claude auth status` misses an API key set in a project's settings. `codex login status` misses keys in the environment.

## Decision

- **Setup replaces saved trust.** The guard accepts the clone in which the operator started the top thread, its worktrees, and clones a confirmed [workspace run](/adr/0068-confirm-one-sequential-workspace-run) names, whoever started its thread. Otherwise the operator is asked once per run. The skills never write a trust entry.
- **A subscription is a sign-in without another configured route.** Look for overriding keys by name, because the status commands miss them.
- **Extra cost needs one approval per run.** It binds account, use and limit in the run's private assignments, never in the guard's restrictions. Workers can pass it on unchanged. Credits that cannot be seen are disclosed, not asked about.
- **A trust prompt or usage limit holds the affected work,** and so does Codex under `approval-required`. Nothing moves to a paid route by itself.

## Consequences

Ordinary runs start without questions. Without a trust entry, Claude Code ignores a project's allow rules and Codex its project folder. An operator who leaves credits enabled can be charged after the disclosure. The guard counts starts but cannot enforce an amount of money. Old and new helpers must not be mixed.

## Alternatives considered

- **Write the trust entries.** That changes client security settings outside the project.
- **Ask whenever credits are unseen.** Every run would ask, since no client shows them.
- **Accept any thread in T3 Code.** An agent could open a project the operator never chose.
