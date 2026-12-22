# Parallel delivery replay

Run `node --test test/parallel-delivery*.test.ts` from a local snapshot.
The replay follows both issues in one repository. A second file checks
malformed inputs and task and effort limits independently. Both run in
the ordinary suite. The default comparison uses the recorded model result
and needs no history. For a live pair, set
`PARALLEL_DELIVERY_BASELINE` to the root of a separate local export of
`c2d8341836fbd6c2d14187c4ade9e684d4a129e4`. The test checks the digest of
the four baseline inputs before executing either side. An incorrect export
fails the comparison. The candidate input digest covers the runtime sources,
references and replay code. Repeat the comparison after any change to them.

## Reproduce the comparison

From a clean checkout with the pinned toolchain and installed dependencies, run
`node --test test/parallel-delivery.test.ts` for the candidate. To execute both
sides, use an empty private export of the four inputs from the approved baseline.

```sh
base=$(mktemp -d) || exit 1
git archive c2d8341836fbd6c2d14187c4ade9e684d4a129e4 \
  scripts/work-loop.sh scripts/worklock.sh scripts/resolve-config.sh \
  skills/work/supervise-repo/REFERENCE.md | tar -xf - -C "$base" || exit 1
PARALLEL_DELIVERY_BASELINE="$base" node --test test/parallel-delivery.test.ts
```

The test prints the input digest with its results. Times use the fixture clock.

| Measurement                                | Pinned model | Current recipes |
| ------------------------------------------ | -----------: | --------------: |
| First eligible published handoff (seconds) |           12 |               8 |
| Eligible owner wait (seconds)              |            2 |               0 |
| Redundant full checks                      |            1 |               0 |
| Time in those checks (seconds)             |            2 |               0 |

## What is measured

The clock starts at admission. Both runs have four resource units, six task
admissions and the same issue effort limits. The first issue has an owner
and two isolated contributions. The other issue waits for a decision at
second 15. Both change the same helper and its generated consumer. The
fixture generator copies the helper byte for byte. Drift compares Git blobs.
A full fixture check also requires the combined content expected for that
revision.

Contributions arrive at seconds 2 and 5. Incorporation takes 3 and 1 seconds.
A restart after the first incorporation replays both results. A stale copy
cannot complete the common snapshot. After a successful two-second check
the owner requests the same evidence again before publishing. Measure to
the first published head that passes the handoff recipe. Count only eligible
time with free capacity, no listed wait and no progress. A repeated full
check counts only for an identical binding, including authority.

The **baseline model** defers the first contribution to the wake at second 4
and repeats the identical check. These are assumptions about gaps in the
earlier workflow. Historical timings and repeat counts are unknown. Neither
waiting for every worker nor refreshing every branch is assumed. The model
reaches handoff at second 12, with two seconds of eligible wait and one
redundant check costing two seconds. Missing prior proof means unknown
history and requires a fresh check.

An independent review requests a fix costing one second. Replacement heads
need fresh evidence. The first issue advances the base one second into the
other issue's check. Git detects a conflict before the second owner integrates
the tip. The replay rejects stale base, verdict and missing CI evidence.

## Accounting

The first issue spends four task admissions on implementation, review,
rework and fresh review. The second spends two on implementation and review
after the decision. Each handoff uses the current implementation admission
and published head. Each stage holds its own issue lock.

The first issue has six effort starts and attempts, including the two
contributors, and two review entries. The second has two starts and attempts
and one review entry. Before claiming, reserve the first owner and both
contributors in one effort request. Each has a separate launch ID. Once the
owner holds the issue claim, reserve the pair's capacity together under one
auxiliary item. Check each start and settle it on its own evidence. The
auxiliary reservation ends only with both exit proofs. Each executed full
check reserves and releases capacity under its own ID. Reuse starts no
check. The model executes eight checks and the candidate executes seven.

A separate probe caps effort at two starts and rejects the whole batch.
The task ledger independently rejects a third admission under a two-item
ceiling, even when both prior admissions ended in proven no-starts.

## Evidence boundary

Both sides run their own supervisor selection, handoff, task, effort, lock,
CI and landing preview helpers. Only the candidate has the contribution,
reuse, delivery state and idle fragments. The test executes them from the
references. The paired fixture models the split, control flow, authorization,
worker selection, tracker and launch history, verdicts and remote effects.
It supplies a hypothetical green result and verdict to isolate stale-base
refusal before the second issue's actual handoff.

Each implementation owner locks its `implement-<ref>` checkout before taking
the issue lock. Each contributor locks only its detached checkout at
`part-<ref>-<contributor-run>`. Both paths live under `tituskirch-skills/work/`
in the absolute Git common directory. Here `<ref>` is the issue number.
The replay observes all three tree locks at once and checks the same issue
owner from both contributor checkouts.

The second process's reply is lost. The owner recovers the commit from the
assigned checkout after observing the process exit. For both contributions
it verifies the detached HEAD, parent, changed files and component checks.
The owner keeps both checkouts outside automatic cleanup and rechecks them
through integration. Private records bind these results to the assignments
and receipt times. Contributors supply no ordinary issue outcome.

Git history, conflicts and the two ledgers are real in a disposable repository.
Restart reloads private records and checks the surviving locks and charges.
The fixture reads immutable blobs by full commit ID once. It rereads mutable
refs and lock stamps, including the shared claim after the interruption.
Helper timestamps use real time. All measured intervals use the fixture clock.
No model or hosted job runs and no merge is submitted.
