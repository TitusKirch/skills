---
name: optimize
metadata:
  summary: Pursues measurable engineering goals through controlled experiments and evidence-based stopping.
description: Optimize a measurable engineering outcome such as latency, memory, startup time, artifact size or throughput. Use when asked to hit a performance target, beat a benchmark, challenge an apparent limit or explore unconventional designs while preserving guarantees. Test the benchmark, challenge assumptions, and keep experimenting within scope until the goal is verified or the remaining constraint is evidenced. Trigger phrases include "get p95 below 100 ms", "reduce peak memory", "speed this up", "mach den Start schneller" and "prüfe, ob das Ziel wirklich unerreichbar ist".
allowed-tools:
  - Read
  - Grep
  - Glob
  - Edit
  - Write
  - Bash(git rev-parse HEAD)
---

# optimize

> Bring p95 below 100 ms at 200 requests per second, ideally 50 ms. Preserve authorization, freshness and the response contract. You may redesign the implementation.

## Workflow

1. **Define the finish line.** Record the metric, units, workload, hardware, current value or baseline plan, target and optional stretch. Name the guarantees that must hold and the budget for time, spending, compute and outward actions. Show the baseline plan, checks and first trial.
2. **Prove the benchmark can see a change.** Save the command, inputs, environment and revision (`git rev-parse HEAD` in Git). Run a known faster or slower control. If the harness misses its effect, correct it and remeasure the baseline, explaining why the old samples are incomparable. If no valid control can be measured, report inconclusive. Freeze workload, metric and comparison conditions for each experiment. Repeat the baseline to measure spread. Separate conditions that affect interpretation, such as cold and warm runs.
3. **Challenge assumptions.** For each apparent limit, identify whether it comes from a user requirement, a verified constraint, a design choice or an untested belief. Reconstruct the problem from the guarantees before carrying forward a prior impossibility claim. Profile the work. Compare a local improvement with a different mechanism where useful. Look for work to eliminate, safely reuse, parallelize or represent differently. For each hypothesis, name the expected effect, cheapest disproof, failure risks and rollback.
4. **Run reversible trials.** Identify the state of each trial and vary the proposed mechanism under comparable conditions. Discard samples affected by unrelated edits or competing load outside the workload. Rerun within scope or report the blocker. Verify outputs and execution conditions separately, including required work and build profile, and measure costs shifted to setup, hardware, memory, other workflows or maintenance. Keep a gain only when repeats exceed observed noise, guarantees hold and trade-offs fit the user's priorities. Record failures, undo only rejected trial edits and preserve unrelated work. If safe rollback is unavailable, stop and identify the remaining edits. Re-profile after gains. Repeated failures sharing a premise call for a direct test of that premise and a different mechanism.
5. **Verify and stop on evidence.** Keep the best reproducible result. Continue while the required goal is unmet and an informative trial is feasible and authorized. Repeat comparable measurements on the delivered tree and run the repository gate where available. Withhold verified success when required evidence is missing. Respect permissions for commits, remote actions, spending and deployment.

## Report

| Outcome                              | Evidence                                                                                         |
| ------------------------------------ | ------------------------------------------------------------------------------------------------ |
| Goal met                             | Baseline and final samples, comparison conditions, preserved guarantees, gate and trade-offs     |
| Primary met, optional stretch missed | Both results, remaining gap and scope for further work                                           |
| Proven limit                         | Lower-bound calculation or reproducible evidence, binding constraints and what could change them |
| Inconclusive or blocked              | Best verified result, failed hypotheses, exact blocker and next discriminating experiment        |

A mandatory 75-second serial operation bounds elapsed time above a 60-second target while it remains mandatory. A 75-second observation or a plateau supplies no lower bound. Stop with the best evidence available when authorized time, compute or access runs out.

<skills-plan>

## Presenting the plan

Whatever this skill puts in front of a human to decide on — a plan, a preview, a candidate list, a
findings report — is read **once, in a terminal**, so **every part of it renders on arrival**.

- **Never fold it behind a control.** A terminal cannot open `<details>`/`<summary>`, a tab or a
  "show more": only the summary line prints, and the human confirms a plan whose body never
  reached them.
- **Shorten instead of hiding.** Show every item that needs a decision, each with a visible id and
  its effect. Group the rest by something the reader already thinks in (kind, verdict, ecosystem)
  with a count and a reason, and name the command that shows them in full.
- **This binds the message, not the files it writes.** A `<details>` block in a README, an issue,
  a pull request or a docs page renders in a browser and is fine there.

</skills-plan>

<skills-tldr>

## Leading the report

The report this skill ends with is read **once, in a terminal**, so it **opens with its result**:
a `## TL;DR` section before every other heading — `## Kurzfassung` in a German run — holding, in a
few lines:

- **the counts**, per group, in the words the groups below use, with the total stated;
- **what the run acted on**, or proposes to — or that it acted on nothing;
- **the decision asked for**, said plainly, or **no decision needed**;
- **whatever the run could not establish** — a check that never ran, a list it could not read —
  because a reader who stops here must not leave with a picture the rest would correct.

**The lead opens the detail, it does not replace it.** Every item that needs action renders in full
below. A group that needs none may be counted with its reason and the command that lists it.
**"Nothing found" is a result too:** one line, naming the scope that was searched. The `tldr`
skill fixes the same opening for the summaries it writes on request.

</skills-tldr>

Open [REFERENCE.md](REFERENCE.md) at the baseline to record comparable trials, or before final verification to resolve the repo's gate and report its evidence.
