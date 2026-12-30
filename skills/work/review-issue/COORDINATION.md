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

Queues lock `implement`, `review` or `refine` first through batch report including reconcile. If held report and exit. Direct units run independently. Mint worker IDs. Heartbeat per issue. When holding `tree` stamp `sh "$skill/templates/worklock.sh" heartbeat tree "$run" <ref>`.

Sequential implement drains retain `tree` across workers. Parallel workers lock separate trees. Contributors lock only theirs while owners retain issue locks. Supervisors lock during upkeep. Held tree stops drains before lease. Skip locked issues and, in work loops, refinement states.

Reconcile under issue lock. Reread state and artifact, write and release. Live locks exclude recovery regardless of age or assignment. Report orphaned locks unchanged with issues untouched. Unattended skip those issues and stop on orphaned tree or drain. Absence proves only local inactivity. Keep age and assignee guards. Removal needs original assignment write proof or complete history linking it to claim.

### Early recovery

Off by default even on failure, cancellation or completion. Report thread and state for human intervention. Only where a repository decision proves client exit, the launching drain alone may recover once per issue. Require in order revoked assignment, completed `task_cancel`, no active run, children or background tasks and rejected `accept`.

1. Reap only matching host and worker issue lock. Stop on foreign (12), leaving replacement, or error (2), including failed owner read leaving lock intact.

```sh
sh "$skill/templates/worklock.sh" reap implement:42 "$worker" # 0 reaped or free
```

2. Reconcile under lock. Reread issue, claim history and artifact. Waive age and assignee guards only for matching current reaped `claim=`, unreplaced during worker lifetime with no later transition. Only proven original runs resume or release private claims. Otherwise hold for operator reconciliation.

On required read, write or verification failure stop that issue without retry this run. Preserve unpublished work. Report evidence, reaped owners and confirmed state per issue, plus failed step, lock disposition and unknown current state on failed readback.

### Other machines

No independent clones even locally. Coordinator locks issue and leases first, heartbeats through handoff then releases. Remote workers never lock, lease or reconcile. Stop writes on orphan or release. Private workers verify identical binding and operational state too.

### Changing versions or labels

Finish all older drains and direct runs before migration. Lock paths and stale handling can differ. Preview mappings in setup and confirm migrations before retiring names. Missing labels can look empty. Enable `reviewing` only once all drains recognize it to avoid competing verdicts and missed orphans.

</skills-worklock-coordination>
