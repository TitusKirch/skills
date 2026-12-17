---
name: optimize-ci
metadata:
  summary: Investigates slow CI and works toward a time target with measured experiments and coverage checks.
description: Speed up a CI pipeline, investigate slow CI jobs, or bring feedback time under a budget. Use for requests like "get CI under three minutes", "why does the Windows job take so long?", or "mach die Pipeline schneller". Define the measured scope, find the critical path, run authorized experiments and verify that the same checks and outputs still run. Continue on a miss while useful experiments remain within scope and budget. Use for CI performance across providers and languages.
allowed-tools:
  - Read
  - Grep
  - Glob
  - Edit
  - Bash(git --no-optional-locks status --short)
---

# optimize-ci

Start with available evidence, repository verification and branch rules. Read the shared [config](REFERENCE.md#config) before experiments.

## 1. Define success

- Record the workflow, event, platforms, target, required reliability and cache conditions, and runner-minute or concurrency budget. Establish missing limits before experiments. Inventory required statuses, reusable workflows and their actual commands, test suites, builds, artifacts, permissions, cache trust boundaries and the local verification command.
- Track three measures separately. **Gate latency** ends when the required gate finishes. **Workflow elapsed** runs from creation through queueing, setup, the last job and post-job cleanup. **Summed job time** adds runner time across jobs and can rise as elapsed time falls.
- Confirm authorized pushes, runs and capacity. Before forge calls, resolve the [forge and host](REFERENCE.md#the-forge-and-its-host). Use local, recorded or independent provider evidence if forge access is unavailable and identify outstanding validation.

## 2. Find the critical path

Sample comparable successes and log failures and cancellations. Trace dependencies and timestamps through completion, including queueing, contention and cleanup. Read slow commands and use step timings or local probes to isolate compilation, fixtures, redundant work, I/O and startup. Follow [author authority](REFERENCE.md#author-authority) for logs and redact secrets.

## 3. Experiment within budget

1. Select the current bottleneck. Write a prediction and the observation that would falsify it. Change one factor where practical and label confounded results.
2. Choose techniques and worker counts from the measurements. Remove redundant invocations, safely share builds, isolate costly fixtures, overlap independent jobs, balance shards by duration or reduce restore overhead where justified. Check contention and summed job minutes against capacity.
3. Keep the local gate and run [isolated verification](REFERENCE.md#running-the-repos-checks). Benchmark on the actual provider when authorized. Log each attempt with the format in [REFERENCE.md](REFERENCE.md). Investigate failures and undo only your own regressions.
4. Recompute the critical path after each experiment. A green run above target is still a miss. Continue while a feasible experiment remains within scope and budget.

## 4. Prove coverage and repeatability

- Compare baseline and candidate test inventories by platform, suite, name and occurrence count. Account for redundant preliminary invocations separately. Check shard discovery, empty groups, failure propagation, required status names, triggers, build profiles, artifact download and smoke tests, and cache read/write trust. Document coverage or output changes and obtain approval before weakening a requirement. Mark missing evidence unverified.
- Confirm with repeated comparable successes, preferably on the same final revision. Exercise a cache miss where relevant. Remove temporary triggers and probes, inspect the final diff and identify the exact revision each measurement covers. Earlier revisions can demonstrate feasibility. Report any cleanup or other changes still awaiting measurement.

## 5. Report the result

Use the [final report format](REFERENCE.md#final-report). **Target met** requires repeated evidence under agreed conditions. **Ruled out under a constraint** requires a proven bound. **Inconclusive or blocked** gives the best verified result and the experiment, access or capacity still needed.
