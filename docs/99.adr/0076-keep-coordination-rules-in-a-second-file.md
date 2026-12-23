---
title: 'Keep coordination rules in a second file'
description: 'Each work-loop unit keeps rules for queues, delegated workers, recovery and consensus runs in COORDINATION.md, so a direct run on one issue no longer reads them.'
status: 'accepted'
date: '2026-12-23'
---

# ADR-0076 — Keep coordination rules in a second file

Partly supersedes [ADR-0025](/adr/0025-keep-the-work-loops-reference-whole): `REFERENCE.md` stays the one entry point and ownership still decides which skill hosts a rule. Its decision against splitting the file does not stand.

## Context

ADR-0025 kept the reference whole because the conditional part was 5.1 KB. It asked whoever reopens the question to name which sections are conditional and for whom. By now `implement-issue`'s reference alone held about 42 KB that only a coordinating run needs, and an agent that opened the file read all of it.

## Decision

`implement-issue`, `review-issue` and `refine-issue` each keep a second file, `COORDINATION.md`.

| Read by                               | Sections                                                                                                                                                                           |
| :------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Queues and supervisors                | Cap, reconcile, holds in a queue, between issues, sweeping worktrees and runner checkouts at startup, rolling and refinement admission, mutex, queue state, the drain's lock rules |
| Runs that delegate, and their workers | Launching a worker or reviewer, starting a refinement worker or pair, usage records, worker effort, integrating contributions                                                      |
| Recovery                              | Reconcile, early recovery, other machines, changed versions or labels, late CI matching on GitHub                                                                                  |
| Consensus runs                        | Consensus mode with its pair, rounds and blocks                                                                                                                                    |

- **`REFERENCE.md` says when to open it**, and tells the agent to load single sections.
- **A section ends at the next heading of any level.** A subsection is read only where the reading map, `SKILL.md` or a section already read names it, so a required section can keep a rare case below it.
- **What a direct run can meet stays in `REFERENCE.md`** under its own heading, such as a held or orphaned lock.
- **The worker preflight marker moves with the launch rules.** Mixed layouts are refused.
- **The lock block has two parts**, one per file.

## Consequences

The path a normal direct run on GitHub must read shrank by 25 % in `implement-issue`, 23 % in `review-issue` and 25 % in `refine-issue`, in bytes against the revision before the split. It counts `SKILL.md`, the GitHub recipe and every section those, the reading map and the sections read name for such a run, in sibling skills too. Nothing keeps the figures from drifting, and real token savings are unmeasured. A rule about a lock can now sit in either file, so a change to one part has to check the other. A subsection nobody names is never read, so moving text below a heading needs a pointer to it. A coordinating run opens one more file.

## Alternatives considered

- **Shorter rules in one file.** Repetition is mostly gone, and the rest are distinct rules.
- **A file per topic.** It needs an index and several reads per run.
- **Move the rules into the queue skills.** A direct run can also delegate or split work, and it cannot rely on a queue being installed.
