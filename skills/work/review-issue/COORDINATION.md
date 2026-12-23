# review-issue — Coordination

<!-- worker-preflight: task-v4 -->

For review drains, delegated reviewers and late CI results. [REFERENCE.md](REFERENCE.md) says when to open this file. Read only the section you need, with its subsections.

## Launching a reviewer

Require a fresh independent read-only reviewer. For delegation follow **Worker effort** and **Launching a worker** in `implement-issue`'s COORDINATION. Bind this file for direct, queued and retried starts.

## Sweeping runner checkouts

**Sweeping worktrees at startup** in `implement-issue`'s COORDINATION runs this sweep and removes the tree. For its proof find the authorized verdict in issue and bound PR history or the committed local round. Match the exact reviewed SHA or gated tip and verify any required lifecycle write. Keep the tree on incomplete evidence or a newer unfinished review of that checkout.

## Late CI on GitHub

For [a late CI result](REFERENCE.md#a-late-ci-result) a queue hands over.

### Late CI assignee removal

For CI-timeout escalation, prove the recorded claim added the assignee and they held it continuously through the marker. In the paginated issue and PR histories after the marker, the escalation label events and exactly one `unassigned` for that assignee must be contiguous and share the marker author's actor ID. All label events share `created_at` T. Accept removal at T anywhere in the group, or one second later immediately after it. Other times or later assignee changes stop late CI.

### Late CI label mirror

`work.review.githubLabelMirror` is off when absent or false. Accept `{id, login}` only from the repository config committed on the trusted base. Use the config resolver with provenance on that revision. Private overrides and a candidate head cannot grant trust. This setting covers GitHub PR lifecycle label events only.

Prove the issue transition and any lease removal first. Then accept a single subsequent PR mirror if all of these are true.

- The complete histories identify the exact source issue label event IDs and the destination PR label event IDs. An authenticated mirror operation record binds those IDs in one operation for this repository, bound issue and PR. Read that record directly from the integration's existing evidence, where available. Account, order, matching labels and timestamps alone do not link the events.
- Every destination event has the configured GitHub actor ID **and** expected login. Its add/remove and label match the corresponding source event, one for one, using the configured lifecycle labels. The PR's current lifecycle labels reflect that transition.
- The mirror follows the proved issue transition, including any independently proved lease removal. There are no duplicate mirror events, additional changes or unexplained activity in either history.

Missing or conflicting provenance, events or identity stop reuse. Neither the queue nor the worker writes a mirror record.

<skills-worklock-coordination>

## Coordinating the locks

These rules extend [the single-flight lock](REFERENCE.md#the-single-flight-lock).

**Drain lock** (`implement`, `review`, `refine`). Acquire it before any other. A queue holds its loop from reconciliation through batch report. Direct workers run independently. Held drain → exit and report. A drain mints each worker's ID.

**Trees.** A sequential implement drain keeps the lock across workers for its batch. Parallel workers lock separate trees. Each contributor takes only its own `tree`, while the owner keeps the issue lock. A supervisor locks during upkeep. Drains stop on a held tree without leasing.

**Issues.** Queue intake skips a held issue. Work loops skip refinement states. To reconcile labels, assignees or local state, lock the issue, reread state and artifact, write and release.

**Heartbeat** the drain once per issue. A drain holding the tree names the current issue with `sh "$skill/templates/worklock.sh" heartbeat tree "$run" <ref>`.

**Orphans.** Unattended, skip that issue in a drain and stop on a drain or tree lock. During reconcile a live issue lock rules out an orphan regardless of assignee or age. Leave an orphaned lock and issue unchanged and report. Absence proves only that no local worker holds it. Keep the assignee and age guard. To remove an assignment reconcile needs the original write evidence or complete history tying it to the claim.

### Early recovery

**It is off.** A finished, cancelled or failed worker keeps its window. Report its thread and state so a human can decide sooner. Only for a client whose exit is proven by a repository decision may the launching drain recover once per issue, in this order: assignment revoked, `task_cancel` finished rather than requested, no active run, child work or background task, and `accept` refusing the revoked assignment. No later drain inherits this evidence.

1. Use `reap <loop>:<ref> <worker run>`. Reap only matching host and worker. Issue lock `foreign` (12) leaves the replacement and ends recovery. Exit 2 stops recovery and reports the failed step, including an owner read leaving the lock intact. Never reap tree, store, drain, gate or push records.
2. Reconcile under issue lock. Reread issue, claim history and artifact. Bypass age and assignee guards only if reaped `claim=` matches the current claim with no replacement during the worker's life and no later lifecycle transition. Otherwise use ordinary guards. **Private claims never transfer.** Neither age nor a finished turn proves ownership. Only the proven original run may resume or release a private claim. Otherwise hold for operator reconciliation.

Failed required reads, writes or readbacks stop recovery for that issue without retry this run. Keep unpublished work. Report per issue the evidence, each reaped owner and confirmed tracker state. On failure name the step, lock disposition, last confirmed state and, after failed readback, unknown current state.

```sh
sh "$skill/templates/worklock.sh" reap      implement:42 "$worker"   # 0 reaped · free · 12 not that worker's
```

### Other machines

They may work only under a coordinating claim. The coordinator locks the issue and takes any lease first, heartbeats throughout and releases after handoff. Remote workers never lock, write leases or reconcile. Stop before another tracker write on released or orphaned claims. Private workers must also verify the same binding and operational state. Independent clones are unsupported even on one host. Never rely on detection or reconcile guards to protect against them.

### Changing versions or labels

- Finish every earlier drain and direct run first. Older copies can lock different paths, omit tree or store locks or delete stale locks.
- Missing label queries can succeed with empty results. Use setup’s mapping preview and confirm required migrations before retiring old names.
- Enable `reviewing` only when all drains understand it. Older drains review straight from `awaitingReview`, compete on verdicts and miss `reviewing` orphans.

</skills-worklock-coordination>
