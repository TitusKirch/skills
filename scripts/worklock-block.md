Canonical spec for the work loops' single-flight lock. `scripts/gen-skills.ts` writes it
inside each work skill's `<skills-worklock>` element; `pnpm skills:check` fails if a copy
drifts. Edit it here, never in a skill.

Everything below is self-contained: a skill can be installed alone, so it must not link
to another skill or to a file at the repo root.

It is mirrored into the three **units** that take a lock (`implement-issue`, `review-issue`,
`refine-issue`), not into the three queues. A queue cannot run without its worker, so it
**names** the worker's REFERENCE for this spec and keeps it out of its `SKILL.md`.

How a lock is made, stamped, judged and released is `scripts/worklock.sh` and is held by
`test/worklock.test.ts`. This text says which lock a run takes, when, and what its
answer means.

<!-- worklock:body -->

## The single-flight lock

Separate locks serialize drains of one loop, workers on one issue and edits in one tree.

| Lock                   | Name for the script                                 | Taken by                                                                                                                          | Excludes                                                                        |
| :--------------------- | :-------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------ |
| **drain**              | `implement`, `review`, `refine`                     | `implement-issue-queue`, `review-issue-queue`, `refine-issue-queue`, each for its whole batch                                     | a second drain of that loop                                                     |
| **issue**              | `implement:<ref>`, `review:<ref>`, `refine:<ref>`   | every worker of that loop, direct or under a drain, from before its lease to its hand-off, verdict or record                      | a second worker of that loop on the issue                                       |
| **tree**               | `tree` — of the working tree the call is made in    | every `implement-issue` worker, in the tree it edits; a **sequential** implement drain for its batch; `supervise-repo`'s upkeep   | a second run editing that tree                                                  |
| **store**              | `store`                                             | under `tracker: local` only: any run writing a transition, for that one write                                                     | a second write to the store's index and branch tip                              |
| shared-branch **gate** | `gate:<name>` (review), `push:<name>` (implementer) | under `branch:<name>` only: every review gate and every implement push on `<name>`, and `supervise-repo`'s push of upkeep commits | a push landing while a review gate runs ([below](#the-shared-branch-gate-lock)) |

`<ref>` is the issue as its tracker spells it: the number, the Linear key, the `local` file's id. The locks live under `$(git rev-parse --git-common-dir)/tituskirch-skills/work/` (a drain's is `<loop>.lock`, an issue's `<loop>/<ref>.lock`), where every worktree of the clone sees them. The tree lock is in that tree's own git dir.

**Every lock step is one call of [`templates/worklock.sh`](templates/worklock.sh)**, made inside the repo, never spelled out by hand. `$skill` is this skill's own directory:

```sh
run=$(sh "$skill/templates/worklock.sh" id)                       # ONCE per run; a literal in every later command — a drain's worker takes the id its prompt names
sh "$skill/templates/worklock.sh" acquire   implement:42 "$run"   # 0 acquired · 10 held · 11 orphaned
sh "$skill/templates/worklock.sh" heartbeat implement:42 "$run"   # 0 refreshed · 12 not this run's any more
sh "$skill/templates/worklock.sh" release   implement:42 "$run"   # 0 released · 12 not this run's
sh "$skill/templates/worklock.sh" judge     implement:42          # 0 free · 10 held · 11 orphaned
sh "$skill/templates/worklock.sh" reap      implement:42 "$worker"   # 0 reaped · free · 12 not that worker's
```

**Branch on exit status.** `2` means the call failed. A held or orphaned lock's report names the path, owner (`host=`, `run=`, `issue=`, `refreshed=`), `age=` and `window=`.

**Which locks a run takes:**

- **Implement**: the tree lock, then the issue lock. Direct workers run independently of the drain lock.
- **Review**: the issue lock, which also covers the isolated gate's tree.
- **Refine**: the issue lock, including where `refining` is off. The work loops skip refinement states.
- **Queues**: the drain lock. A sequential implement queue holds the tree lock for its batch. Parallel implement workers lock their own trees.
- **Reconcile writes** (labels, assignees or local state): take the issue lock, re-read the state and artifact, write, release. Held → leave the issue alone.
- **`branch:<name>`**: take the gate or push lock around each review gate or implement push.
- **`tracker: local`**: take the store lock for each transition. Assert the branch, re-read the state, write and commit only the issue file, then release.

**Order: drain, tree, issue, tracker lease, gate, store.** Release in reverse, keeping the issue lock through the hand-off, block or verdict write. The lease flip has no compare-and-swap.

**Every exit explicitly releases this run's locks.** A sequential drain keeps its tree lock across workers. A command's trap would release its lock at once.

### Lease assignee

The unit or reconcile ending `implementing` or `reviewing` clears the assignment that lease added. This covers hand-offs (confirmations included), verdicts, returns and reclaims. Without a lease, preserve assignees.

1. **On claim**, read assignees before writing. Add the runner only if absent and the tracker can preserve existing assignees. Confirm the label and assignment and retain the before and after assignees and evidence of the addition in the claim write.
2. **At exit**, under the issue lock (and the store lock on local), re-read the claim, assignees and assignment history. Clear only the assignment proven to have been added by this claim and still in effect. Preserve later assignments, including a re-add of the same account. Reconcile needs the original write's evidence or complete tracker history tying the assignment to it. A login, claim actor, age or lifecycle proof alone is insufficient. If ownership is uncertain, preserve and report the assignment. Leave existing leftovers for the maintainer.
3. **Write and read back** the lifecycle and assignees together where one write is supported. Failed write or read-back → `error` with the last confirmed state. Never reverse a landed transition or retry the assignee change alone.

**A held lock is not waited on**, except the gate lock and the store lock, which is seconds old: retry that one for about a minute, then stop and report.

| Held              | Action                                                                                                                                                                           |
| :---------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a **drain** lock  | a second drain **exits** and reports                                                                                                                                             |
| an **issue** lock | a **named** issue: **stop and report** the holder. A **self-selected** one, or one in a drain's queue: **skip it** and take the next. Never lease it, label it or comment on it  |
| the **tree** lock | **stop before any tracker write** and report the issue the holder is on. A direct run then **offers its own worktree** (below); a drain stops and reports, having leased nothing |

**A busy tree is a reason to move.** A direct `implement-issue` names the issue in the holder's record and **asks whether to continue in a worktree of its own**. Unattended, it stops and reports instead: a tree costs a full install, and that is the human's call. On a **yes**:

1. Use `git worktree add` at `<absolute git-common-dir>/tituskirch-skills/work/implement-<ref>` with the issue's branch strategy.
2. Lock that tree before installing or editing, then take the issue lock.
3. After the confirmed hand-off, clean up from the original checkout under both locks. See **Cleaning up worktrees** in `implement-issue`'s REFERENCE.

**Heartbeat at every boundary**: a drain once per issue, a worker at each step boundary, its issue lock and its tree lock together. A drain holding the tree lock names the issue its worker is on: `sh "$skill/templates/worklock.sh" heartbeat tree "$run" <ref>`. **Status `12` means the lock is no longer this run's: stop before any further tracker write and report.**

**Held or orphaned is a matter of the last heartbeat.** The script says `held` while the record was stamped within `work.lock.staleAfter` seconds (default 14400, four hours), and `orphaned` after that. The window must be longer than the longest single step between two heartbeats, which is the implementation itself. A record the script cannot parse counts as a live holder: report the shape found, since nothing else will bring a human to it.

**An orphaned lock is still held, and no run removes it on its own.** Two runs reclaiming one lock can both end up inside, and a suspended holder can come back. Report it as **probably orphaned**, with its `host`, `run`, `issue`, age, path and the removal command the script prints. Unattended, a drain skips that issue and goes on, and a drain or tree lock stops the run as above. An **attended** run may offer the removal, runs it only on an explicit yes, and then acquires again, which can still lose to another run.

**The issue lock settles the reconcile within this clone.** A **live** one means a worker is on the issue here, so it is never an orphan, whatever its assignee or age say. An **orphaned** one leaves the issue as it is and is reported. A **missing** one only says that nobody here works it, so the reconcile's assignee and age guard still applies.

<a id="a-worker-seen-to-end"></a>**A drain frees at once what a worker it saw end left behind.** Each worker takes its locks under the run id the drain minted with `id`.

**Bind the claim when writing it.** Under the issue lock, read the lifecycle history before the claim and confirm the write. Record the event id from the write or from complete read-back history showing just the expected transitions by the writer since the before-read. On `local`, record the commit this write made. Where a label swap has multiple events, join the claim event id and the write's last lifecycle event id with `:`. Ambiguous attribution or missing history leaves no proof. Stamp confirmed proof with `heartbeat <loop>:<ref> <worker run> <ref> <proof>`; later heartbeats retain `claim=`.

After witnessing that worker end without a unit result, the drain does this once per issue before it finishes:

1. **Reap what names the worker**: `reap <loop>:<ref> <worker run>` and, on a shared branch, its `push:` or `gate:` record. Issue lock `foreign` (12) leaves the replacement and ends recovery. Exit 2 stops recovery and reports the failed step, including an owner read that leaves the lock in place. Tree, store and drain locks keep the window.
2. **Reconcile under the issue lock.** Re-read the issue, claim history and artifact. Bypass the age and assignee guards only if the reaped `claim=` identifies the same current claim and there is no later lifecycle transition. A replacement during the worker's lifetime also invalidates the proof. With no proof or a mismatch, use the ordinary guard.

**Only an exit the drain itself observed counts**: under `hc` the exit status or signal the launcher reports for that worker; under `builtin` a return only where the host guarantees the named worker ended, never an asynchronous handle. Silence, a wait for input, a timeout, a failed lookup, a malformed or conflicting result, a reported `error` and the exit of a consensus pass's second worker do not, and no later drain inherits one: the window stays. A required read, write or read-back that fails stops that issue's recovery, unretried in this run. Unpublished work is kept. **The report names**, per issue, the exit observed, each reaped record's owner and the confirmed tracker state — or the failed step, what became of the lock, the last confirmed state, and after a failed read-back that the current one is unknown.

**The locks are exclusive within one clone**, its main working tree and all linked worktrees, and one clone per repository coordinates:

- **The coordinating clone is the authority for claims.** Every drain, direct unit and reconcile of the repository runs there and takes its locks there.
- **Work may run on another machine only under a claim the coordinating clone still holds for it.** That clone takes the issue lock and the lease before handing the work out, heartbeats while it runs, and releases after the hand-off. The remote run takes no lock, writes no lease and runs no reconcile. Under a claim that was released or reads as orphaned, it stops before its next tracker write.
- **Two independent clones working one repository are unsupported**, on one host or several. Nothing detects them. On a server tracker the lease, re-read once the issue lock is held, **narrows** the race and is never treated as a lock; on `local` it narrows nothing. The reconcile's guard is a backstop and carries no promise.

**Changing versions or labels:**

- **Let every run of an earlier copy finish before starting one of this copy**, drains and direct runs alike. Earlier copies lock other paths, take no tree or store lock, and may delete a lock they judge stale.
- **A label string has to exist on the tracker before any copy uses it.** A query for a label the tracker lacks exits 0 with an empty list, so the queue stalls silently. Create the label and relabel every open issue first, or pin the old string under `work.labels.<key>` until then.
- **Switch `reviewing` on only once every drain runs a copy that knows it.** One that does not reviews straight off `awaitingReview`, writes a competing verdict and never reclaims a `reviewing` orphan.

### The shared-branch gate lock

A review's verdict needs the branch tip its gate ran on, and every push to `<name>` moves it. This lock applies to **every** gate and push on a `branch:<name>` target, sequential, parallel and direct alike, and never under `worktree`.

| Side                           | Taken                                                                              | `held` (10) means                                                                     | Released                                                            |
| :----------------------------- | :--------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------ | :------------------------------------------------------------------ |
| `gate:<name>`, the review      | **before** the tip the gate runs on is fetched and recorded                        | a push waits or is landing; this run holds nothing                                    | after the verdict's label move, and on every exit without one       |
| `push:<name>`, the implementer | once the commits are rebased onto the fetched tip and the checks are green on them | a review gate is running; this run is **waiting**, and its record keeps new gates out | once the push landed, when it was rejected, and on every other exit |

Several gates hold it at once, and so do several pushes, which the remote settles (push → rebase → retry). A waiting push goes before any new gate.

**Wait with one call**, about nine minutes at most:

```sh
sh "$skill/templates/worklock.sh" wait push:dev "$run" 42   # 0 this run's turn · 10 still held
```

- **Before every call, the first included, `heartbeat` this run's other locks.** `12` ends the run before it waits or pushes.
- **On `10` with `left=` not 0**, call again with the printed `began=` value as one more argument. A held-back push stays unpublished in its tree, under its `implementing` lease.
- **A push waits one stale window at most.** Then the call exits `0` with `overtaking` and names the gates still running: push anyway and report them. The overtaken review runs its gate again.
- **A gate is never forced past a push.** Still `held` with `left=0`, it gives up: no verdict, the issue stays in or returns to `awaitingReview`, and the report names the push.
- **Only the push itself runs under `push:<name>`.** A rejected push **releases first**; if the tip moved, it rebases, checks and takes a turn.
- **An orphaned record holds nobody back here.** The call exits `0` and prints it with its removal command, for the report; only a human removes it.
- **It paces, it proves nothing.** Another clone, a human or an overtaking push still moves the tip, so the review re-reads the tip before its verdict.
