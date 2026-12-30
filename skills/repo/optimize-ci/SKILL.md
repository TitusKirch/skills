---
name: optimize-ci
metadata:
  summary: Investigates slow CI and works toward a time target with measured experiments and coverage checks.
description: Speed up CI across providers and languages. Use for "get CI under three minutes", "why is the Windows job slow?", or "mach die Pipeline schneller". Measure the critical path, run authorized experiments and verify that checks and outputs are preserved. Continue while useful experiments fit the scope and budget.
allowed-tools:
  - Read
  - Grep
  - Glob
  - Edit
  - Bash(git --no-optional-locks status --short)
---

# optimize-ci

Before forge reads apply [The forge and its host](REFERENCE.md#the-forge-and-its-host). Use only `gh` for GitHub workflows, runs and other GitHub evidence. Read [config](REFERENCE.md#config), verification and branch rules before experiments. Use [product routing](REFERENCE.md#product-routing) for existing callers, reports and requested setup or migration.

## 1. Define success

- Set workflow, event, platforms, target, reliability, cache conditions and runner-minute and concurrency limits before experiments. Inventory required statuses, reusable workflows and actual commands, tests, builds, artifacts, permissions, cache trust, coverage thresholds and the local gate.
- Measure **gate latency** to required-gate completion, **workflow elapsed** from creation through queueing, setup and cleanup, and **summed job time** across runners.
- Confirm pushes, runs and capacity. If forge access fails, use local, recorded or independent provider evidence within its scope. Flag missing live validation.

## 2. Find the critical path

Group comparable successes by cache state. Log failures and cancellations separately. Trace dependencies and timestamps through completion, including queueing, contention and cleanup. Read slow commands and use step timings or local probes to isolate compilation, fixtures, redundant work, I/O and startup. Follow [author authority](REFERENCE.md#author-authority) for logs and redact secrets.

## 3. Experiment within budget

1. Predict how the bottleneck should change and what would disprove it. Test against a plausible rival with step timings or counters. Isolate one factor where feasible. Repeats measure variation. If confounded, report the difference, cause unknown and missing comparison.
2. Choose techniques and worker counts from the measurements. Remove redundant invocations, safely share builds, isolate costly fixtures, overlap independent jobs, balance shards by duration or reduce restore overhead where justified. Check contention and summed job minutes against capacity.
3. Keep the local gate and run [isolated verification](REFERENCE.md#running-the-repos-checks). Benchmark on the actual provider when authorized. Use the [experiment log](REFERENCE.md#experiment-log) for each attempt and control. Investigate failures and undo only your own regressions.
4. Recompute the critical path after each experiment. A green run above target is still a miss. Continue while a feasible experiment remains within scope and budget.

## 4. Prove coverage and repeatability

- Require equivalent successful outputs and work, including delegated edits. Match test counts by platform, suite and name across shards. Track redundant preliminary runs separately. Check shard discovery, empty groups, failure propagation, required statuses, triggers, builds and profiles, artifact downloads and smoke tests, permissions, cache read/write trust and coverage thresholds. Document changes to coverage or outputs and get approval before weakening requirements. Mark missing evidence unverified.
- Claim a gain only beyond repeat variation with a sensitive measure. Repeat both sides, preferably testing the final revision. Exercise relevant cache misses. Remove temporary triggers and probes, inspect the final diff and identify the exact revision each measurement covers. Earlier revisions can demonstrate feasibility. Report any cleanup or other changes still awaiting measurement.

## 5. Report the result

Use the [final report format](REFERENCE.md#final-report). **Target met** requires repeated evidence under agreed conditions. Show baseline and candidate samples, units, spread and target verdict. Even when the target is met, withhold rollout if the gain falls within noise or spread is unknown. **Ruled out under a constraint** requires a proven bound. **Inconclusive or blocked** gives the best verified result and the experiment, access or capacity still needed.
