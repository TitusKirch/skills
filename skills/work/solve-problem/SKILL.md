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

For routine, fully specified tasks, go straight to the authorized work and checks.

1. **Define what must survive.** Record the goal, existing capabilities, acceptance checks, user decisions, safety constraints and permissions. Identify implementation choices and untested assumptions. For timing, record workload, outputs and conditions.
2. **Explore alternatives.** For a consequential choice, compare a conventional fix with an approach that challenges a premise. Ask what work can disappear, move, overlap or be safely reused. Treat prior impossibility claims as hypotheses. Run a second small, reversible trial when it could change the choice. Compare behavior, compatibility, cost and reversibility under the same checks.
3. **Choose a plan.** State the mechanism, smallest useful experiment, predicted result, failure signal, rollback and checks. Keep it proportional. Proceed under existing authorization.
4. **Execute and adapt.** Run repository checks through the [verification procedure](REFERENCE.md#running-the-repos-checks). When evidence falsifies a premise, revise the plan and rerun affected checks. Retest combined trials. Keep a reproducible alternative and undo only your isolated changes. Stop affected work if recovery is uncertain. Reopen decisions that change requirements or need authority.
5. **Audit the apparent win.** Compare behavior, outputs, compatibility, security, cost and operational burden with baseline. Locate changes with `git diff --stat`. Verify the final result through the same procedure and check protected capabilities separately. Report an unavailable gate and stop steps that require a pass. Name losses and explicitly accepted trade-offs.
6. **Challenge each unaccepted loss.** Test the premise that made the trade-off look necessary when a feasible authorized experiment could restore the capability. Remeasure the whole outcome. Finish when the agreed outcome is verified or a specific limit or blocker is evidenced.
7. **Report the evidence.** Give the result, what changed and what survived, remaining differences, and reproduction steps. Distinguish observations, hypotheses and untested conditions.

## Guardrails

Speculate about approaches and substantiate outcomes. Respect permissions for credentials, signing, production data, destructive actions, external communication and security controls. Keep trials isolated and reversible.

## Reference

Open the [reference](REFERENCE.md) before running repository checks or when testing whether a trade-off is necessary.
