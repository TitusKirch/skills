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

Three things collide inside one clone: two **drains** of one loop, two **workers on one issue**, and two **runs editing one working tree**. Each has its own lock, which excludes that collision and nothing wider.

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

**Branch on the exit status, never on the text.** `2` is a call the script cannot serve. For a lock another run holds it also prints what a report has to name: the path, the owner record (`host=`, `run=`, `issue=`, `refreshed=`), its `age=` and the `window=`.

**Which locks a run takes:**

- **A direct `implement-issue`**: the **tree** lock, then the **issue** lock. Never the drain lock, and a held drain lock never stops it.
- **A direct `review-issue`**: the **issue** lock only. It never edits the working tree; its gate runs in a tree of its own, derived from the issue's ref, which the issue lock covers.
- **`refine-issue`**: the **refine issue** lock only, before its `refining` claim and also where that label is off. A pass edits no tree, and the loops never select an issue in a refinement state.
- **A queue**: its **drain** lock, and each of its workers the **issue** lock. A **sequential** `implement-issue-queue` also takes the **tree** lock for the batch, and its workers run under it without re-taking it. **Parallel**, each worker takes the tree lock of its own worktree.
- **A reconcile that writes** a label, an assignee or a `local` state: that issue's **issue** lock, for the write. Held → leave the issue alone. Under the lock, **re-read** the state and the artifact, then write and release.
- **Under `branch:<name>`**, in addition: every review gate and every implement push its side of the **gate** lock.
- **Under `tracker: local`**, in addition: the **store** lock around each transition — assert the branch, re-read the state, write the issue file, commit exactly that file — and never across verify or the implementation.

**One order: drain, tree, issue, the tracker lease (`implementing`, `reviewing`), the gate lock, the store lock innermost.** Release in reverse. The issue lock comes before the lease because the label flip is no compare-and-swap, and it is released only **after** the hand-off, `blocked` or verdict label is written.

**Every exit releases what this run took, and only that** — on success and at every stop, such as a worker that won the tree lock and finds the issue lock held. A sequential drain's tree lock stays with the drain. Release explicitly: each command is its own shell, so a trap would drop the lock at once.

**A held lock is not waited on**, except the gate lock and the store lock, which is seconds old: retry that one for about a minute, then stop and report.

| Held              | Action                                                                                                                                                                           |
| :---------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a **drain** lock  | a second drain **exits** and reports                                                                                                                                             |
| an **issue** lock | a **named** issue: **stop and report** the holder. A **self-selected** one, or one in a drain's queue: **skip it** and take the next. Never lease it, label it or comment on it  |
| the **tree** lock | **stop before any tracker write** and report the issue the holder is on. A direct run then **offers its own worktree** (below); a drain stops and reports, having leased nothing |

**A busy tree is a reason to move.** A direct `implement-issue` names the issue in the holder's record and **asks whether to continue in a worktree of its own**. Unattended, it stops and reports instead: a tree costs a full install, and that is the human's call. On a **yes**:

1. Make the tree with the client's own worktree mechanism where it has one, else `git worktree add` at `$(git rev-parse --git-common-dir)/tituskirch-skills/work/implement-<ref>`, cut as the branch strategy cuts this issue's branch.
2. Take **that** tree's lock **before anything is installed or written into it**.
3. Install from the lockfile and carry on from the issue lock, as a parallel worker does. The report names the tree's path.
4. As the last step, after releasing that tree's lock, **remove the tree** from the tree the run started in: only when it is clean and its work is on the remote, never with `--force`. Otherwise it stays, and the report names it.

**Heartbeat at every boundary**: a drain once per issue, a worker at each step boundary, its issue lock and its tree lock together. A drain holding the tree lock names the issue its worker is on: `sh "$skill/templates/worklock.sh" heartbeat tree "$run" <ref>`. **Status `12` means the lock is no longer this run's: stop before any further tracker write and report.**

**Held or orphaned is a matter of the last heartbeat.** The script says `held` while the record was stamped within `work.lock.staleAfter` seconds (default 14400, four hours), and `orphaned` after that. The window must be longer than the longest single step between two heartbeats, which is the implementation itself. A record the script cannot parse counts as a live holder: report the shape found, since nothing else will bring a human to it.

**An orphaned lock is still held, and no run removes it on its own.** Two runs reclaiming one lock can both end up inside, and a suspended holder can come back. Report it as **probably orphaned**, with its `host`, `run`, `issue`, age, path and the removal command the script prints. Unattended, a drain skips that issue and goes on, and a drain or tree lock stops the run as above. An **attended** run may offer the removal, runs it only on an explicit yes, and then acquires again, which can still lose to another run.

**The issue lock settles the reconcile within this clone.** A **live** one means a worker is on the issue here, so it is never an orphan, whatever its assignee or age say. An **orphaned** one leaves the issue as it is and is reported. A **missing** one only says that nobody here works it, so the reconcile's assignee and age guard still applies.

<a id="a-worker-seen-to-end"></a>**A drain frees at once what a worker it saw end left behind.** The window is for owners nobody here can see. A drain mints a **worker run id** (`id`) per worker it starts and hands it over; the worker takes every lock under it. Where the drain then **witnessed that worker end without a unit result**, it does this before it finishes, once per issue:

1. **Reap what names the worker**: `reap <loop>:<ref> <worker run>`, and under `branch:<name>` its `push:<name>` or `gate:<name>` record. `foreign` (12) → a replacement holds the issue lock: it stays, and this recovery ends. Tree, store and drain locks keep the window.
2. **Reconcile that issue as its loop does**, under the issue lock, issue and artifact re-read. The exit stands in for the reconcile's wait — a claim's age, the assignee and age guard — while **the dead worker's claim is still the current one**: its event (the label event; on `local` the state's commit) lies between that worker's start and exit, and nothing moved the issue since. A newer claim, a human's transition or an unclear read ends the exception: the usual guard decides.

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
