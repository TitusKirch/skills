# Parallel delivery replay

Run `test/parallel-delivery.test.ts` with the Node test runner from a local
snapshot. The default compares the current recipes with the recorded model
result. It needs no history. For a live pair, set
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

The clock starts at admission. Four resource units and six task starts are
available. The first issue has an owner and two isolated contributions.
The other issue waits for a decision at second 15. Both change the same
helper and its generated consumer. The fixture generator copies the helper
byte for byte. Drift compares Git blobs. A full fixture check also requires
the combined content expected for that revision.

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

## Evidence boundary

Both sides run the supervisor selection and handoff fragments against their
runtime sources, including task accounting, lock judgments, CI and landing
preview. Only the candidate has the contribution, reuse, delivery state and
idle fragments. The test executes them from the references. Git commits,
ancestry and conflicts are real in a disposable repository. Forge responses,
authority, lifecycle, review decisions, launches, recovery records and
landing effects are fixture inputs. The ledger uses real time for reservation
freshness only. The replay makes no submission and measures no hosted job,
model or production throughput.
