# GitHub implementation queue recovery model

This development-only pilot explores one approved issue, two distinct implementation
runs, and a GitHub tracker in one coordinating clone. The checked specification is
[model.ts](model.ts). The breadth-first checker in [check.ts](check.ts) visits each
reachable state once and prints a shortest trace when a safety check fails.

## Run

Use Node 26, the repository's existing runtime. The following commands need no
install, credentials, or network access.

```sh
node --version
node scripts/work-loop-model/check.ts
node scripts/work-loop-model/check.ts --fault ignore-reap-owner
node scripts/work-loop-model/check.ts --fault erase-successor-claim
node scripts/work-loop-model/check.ts --fault erase-unlocked-claim
node scripts/work-loop-model/check.ts --fault unassign-during-reconcile
node scripts/work-loop-model/check.ts --fault erase-foreign-claim
node --test test/work-loop-model.test.ts
node --test --test-name-pattern 'replays a witnessed exit' test/worklock.test.ts
```

With Node **26.14.0**, the default run exhausted **106,375 states** and **463,642
transitions**. The progress check covered **4,974 stalled entry states** and
**11,967 distinct non-goal states** under its scheduling assumptions. The checker
exits 0 on success, 1 on a failed property, and 2 when it cannot complete the
exploration or a required scenario is absent.

The model allows one attempt per worker run, one witnessed recovery for A, one
brief edit to an authorized decision or uncovered instruction, and one later
lifecycle transition per claim. Lock age and tracker lease age are independent
two-value clocks. The checker stops if exploration reaches 150,000 states. The
reported run exhausts the reachable space within these bounds, without a trace
length cutoff or sampling.

## State and source mapping

```mermaid
flowchart TD
    Ready["Approved revision, issue lock free"]
    Held["Worker owns issue lock"]
    Claim["Implementing claim on tracker"]
    Proved["Claim proof stamped on heartbeat"]
    Work["Prepared work or pushed draft"]
    Review["Awaiting review confirmed"]
    Orphan["Orphaned lock remains held"]
    Reap["Starting drain reaps matching run"]
    Foreign["Foreign lock stays held"]
    Reconcile["Drain owns issue lock and reads tracker"]
    Authority["Escalated until a human approves covered text"]

    Ready -->|Acquire and read| Held
    Held -->|Write claim| Claim
    Claim -->|Record proof| Proved
    Proved --> Work
    Work -->|Bind draft PR, write and confirm| Review
    Work -->|Authorized decision before push, keep work| Ready
    Claim -->|Heartbeat window expires| Orphan
    Orphan -->|Owner returns and heartbeats| Claim
    Orphan -->|Human clears lock| Reconcile
    Held -->|Starting drain witnesses exit| Reap
    Claim -->|Starting drain witnesses exit| Reap
    Work -->|Starting drain witnesses exit| Reap
    Reap -->|Matching run or lock already free| Reconcile
    Reap -->|Replacement found| Foreign
    Reconcile -->|Covered approval and reclaim allowed| Ready
    Reconcile -->|Bound artifact| Review
    Reconcile -->|Uncovered brief| Authority
    Authority -->|Human confirmation| Ready
```

| Model                                                                                                                                                                                                                  | Repository seam or rule                                                                                                                                                                                                                                                                                                                    |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The issue lock has one run ID and claim stamp. Its owner can heartbeat after a delayed heartbeat if its record still exists. Other worktrees see the same owner.                                                       | [`scripts/worklock.sh`](../worklock.sh) commands `acquire`, `judge`, `heartbeat`, `release`, and `reap`. [ADR-0050](../../docs/99.adr/0050-coordinate-the-work-loops-from-one-clone.md) defines the one-clone authority.                                                                                                                   |
| Tracker label, tracker lease age, assignment, and recorded proof are separate. A worker can exit after the claim and before stamping proof. The drain can observe A's exit separately from the lock aging.             | [Lease and race rules](../../skills/work/implement-issue/REFERENCE.md#lease--race-rules) and [Early recovery](../../skills/work/implement-issue/COORDINATION.md#early-recovery).                                                                                                                                                           |
| Witnessed recovery tries the recorded run once. A foreign record ends it. The drain acquires the issue lock before reading, writing, and confirming a tracker transition.                                              | [Implement queue](../../skills/work/implement-issue-queue/SKILL.md) and [Reconcile](../../skills/work/implement-issue/COORDINATION.md#reconcile). [`scripts/work-loop.sh`](../work-loop.sh) supplies worker observation and result reads, issue selection, and artifact binding and approval reads. The queue orchestrates these commands. |
| A current, witnessed claim or a bound artifact can permit progress despite a recent assigned lease. Missing or superseded proof leaves ordinary age and assignment guards in force. A push alone supplies no bound PR. | [Binding the pushed artifact](../../skills/work/implement-issue/REFERENCE.md#binding-the-pushed-artifact), [Reconcile](../../skills/work/implement-issue/COORDINATION.md#reconcile), and [Early recovery](../../skills/work/implement-issue/COORDINATION.md#early-recovery).                                                               |
| A new authorized decision before push returns the issue and keeps work. Uncovered instructions require human confirmation. The tracker write and read-back can be separated by a loss or read failure.                 | [Which revision the label approved](../../skills/work/implement-issue/REFERENCE.md#which-revision-the-label-approved) and [A human's Decided block](../../skills/work/implement-issue/REFERENCE.md#a-humans-decided-block-on-an-in-flight-issue).                                                                                          |

## What the checks establish

- **Safety.** Within the coordinating clone, at most one worker holds authority
  for the tracker claim. Claim writes require the matching live issue lock and
  an eligible approval. Completion requires the current lease. Reconcile
  writes under its own issue lock against the claim it read. Clearing an orphan
  removes the local lock and proof stamp. The tracker claim survives. A late
  stop must preserve the claim, lifecycle, assignment and lease age whether
  the lock is free, held by the drain or held by a worker. Only the owner can
  release its lock when its claim is superseded. A foreign reap must leave
  both the lock and tracker intact. Unpublished work survives loss,
  takeover and recovery failure. An uncovered edit gains no approval from
  reclaiming a lease.
- **Progress.** From each checked stall after a worker loss, all explored recovery
  paths reach a free lock with covered approval, or a confirmed hand-off. In this
  check the tracker is available, no new worker or brief edit interferes with
  recovery, and a stalled actor cannot delay enabled recovery indefinitely.
  Time crosses both age thresholds as needed. Ordinary attempts can wait for
  eligibility, and a human clears an orphan the starting drain cannot reap.
  The checker excludes idle stuttering and treats a reachable non-goal cycle or
  dead end under those assumptions as a failure. The default run also prints a
  reachable orphan that stays held even after the tracker lease ages, unless a
  human clears it.
- **Recovery failure.** An owner read error leaves the lock in place. A tracker
  read or write error stops the recovery attempt and preserves work. A failed
  read-back stops after the write with the last confirmed state and current state
  reported as unknown. The pilot allows a later independent read of an existing
  hand-off.

Each deliberate fault exits 1 with a shortest counterexample.

| Fault                       | Steps | Violation                                                                          |
| --------------------------- | ----: | ---------------------------------------------------------------------------------- |
| `ignore-reap-owner`         |     7 | The drain reaps B's lock after witnessing A's exit.                                |
| `erase-successor-claim`     |     8 | A clears B's tracker claim and assignment while B's lock and proof remain intact.  |
| `erase-unlocked-claim`      |    10 | A clears the same tracker fields after a human clears both orphaned locks in turn. |
| `unassign-during-reconcile` |    11 | A removes only B's assignment while the drain holds the issue lock.                |
| `erase-foreign-claim`       |    10 | The drain sees B's lock and drops only B's tracker claim.                          |

The default run shows the drain leaving B's lock and claim intact. The
[model regression](../../test/work-loop-model.test.ts) also follows the free-lock
trace without a fault. A stops, B's recent assigned claim survives, and the
drain waits until the lease ages before returning the issue to approved.

The [script regression](../../test/worklock.test.ts) replays the lock transitions
in disposable linked worktrees. It checks that the real script returns
`12 / foreign`, rejects A's late heartbeat and release, and still reports B's
claim stamp. The isolated replay passed and covers local lock behavior. The
checker exercises tracker claim preservation in the model.

## Limits and next step

The model treats each lock command and each tracker write as atomic steps and
interleaves reads, writes, read-back, and loss at their boundaries. GitHub has
no compare-and-swap lease. In the model the drain checks event continuity and
artifact binding using exact information, and a failed write leaves tracker
state unchanged. Tracker responses can be incomplete or ambiguous in practice.
The test does not check event attribution, assignment provenance, or every
read-to-write race with an external actor. The shared-account assignment guard is
modeled as assigned or unassigned. A later lifecycle event is a flag rather
than an event log.

Tree and drain mutexes, launcher evidence, filesystem atomicity within a lock
command, distinct assignee identities, independent clones, additional issues
or runs, review and reviewed heads, shared-branch gates, GitLab, Linear, and
the local tracker are outside the pilot. Eligibility in the model stands for
an open issue with one clear lifecycle label and covered approval. A reported
failure terminates that recovery attempt. Progress with unavailable tracker
reads, unattended orphan clearance, repeated failures, or an unapproved brief
requires assumptions outside the checked progress property.

No implementation defect was established by the replay. The next extension
worth testing is a scripted GitHub fixture that interleaves claim-event
history, artifact binding and a failed read-back. Reproduce a failing model
trace at that seam before proposing any recovery policy change.
