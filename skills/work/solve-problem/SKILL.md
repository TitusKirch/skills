---
name: solve-problem
metadata:
  summary: Explore alternatives, execute a plan and verify the whole outcome.
description: Use for hard engineering tasks with an unclear approach, a goal called impossible, or a win that may sacrifice a requirement. Run reversible trials, adapt the plan and audit lost capabilities. Suits ambitious speed targets, compatible migrations and intermittent bugs. Triggers include "find another way", "can we get this back without losing the speedup?", and "geht das ohne diesen Kompromiss?".
allowed-tools:
  - Read
  - Edit
  - Write
  - Bash(git diff --stat)
---

# solve-problem

Explore freely within the user's authority. Execute a concrete plan and verify the outcome the user asked for. For a routine, fully specified task, go straight to the authorized work and its checks.

1. **Define what must survive.** Record the goal, existing capabilities, acceptance checks, user decisions, safety constraints and permissions. Identify implementation choices and untested assumptions. For timing, record the workload, outputs and measurement conditions.
2. **Explore alternatives.** For a consequential choice, compare a conventional fix with an approach that challenges a premise. Ask what work can disappear, move, overlap or be safely reused. Treat prior impossibility claims as hypotheses. Run a second small, reversible trial when it could change the choice. Compare behavior, compatibility, cost and reversibility under the same checks.
3. **Choose a plan.** State the mechanism, smallest useful experiment, predicted result, failure signal, rollback and checks. Keep it proportional. Proceed under existing authorization.
4. **Execute and adapt.** Follow the plan. When evidence falsifies a premise, identify it, revise the plan and rerun the affected checks. Retest any combination of trials. Keep a reproducible working alternative and undo only your own isolated changes. Stop affected work if safe recovery is uncertain. Reopen decisions that change requirements or need more authority.
5. **Audit the apparent win.** Compare behavior, outputs, compatibility, security, cost and operational burden with the baseline. Locate changes with `git diff --stat`. Check protected capabilities separately from the gate. Name losses and identify which trade-offs the user explicitly accepted.
6. **Challenge each unaccepted loss.** Test the premise that made the trade-off look necessary when a feasible authorized experiment could restore the capability. Remeasure the whole outcome. Finish when the agreed outcome is verified or a specific limit or blocker is evidenced.
7. **Report the evidence.** Give the result, what changed and what survived, remaining differences, and reproduction steps. Distinguish observations, hypotheses and untested conditions.

## Guardrails

Speculation can generate ideas. Evidence establishes results, and applicable permissions govern actions involving credentials, signing, production data, destructive operations, external communication or security controls. Keep experiments isolated and reversible. Runs standalone without config.

## Reference

See [worked examples](REFERENCE.md) for a CI trade-off and a migration trial.
