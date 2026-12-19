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

1. **Define what must survive.** Record goal, capabilities, checks, decisions and limits. Identify choices and assumptions. For timing, record workload, outputs and conditions.
2. **Explore alternatives.** For consequential choices, compare a conventional fix with one that tests a premise. Compare behavior, compatibility, cost and reversibility. Can work be removed, moved, overlapped or reused safely? Treat impossibility claims as hypotheses. Try a second small reversible trial if it could change the choice.
3. **Choose a proportionate plan.** State mechanism, smallest useful test, prediction, failure signal, rollback and checks. Stay within authorization.
4. **Execute and adapt.** Follow the [verification procedure](REFERENCE.md#running-the-repos-checks). Revise the plan when a premise fails, rerun affected checks and retest combined trials. Keep a reproducible alternative. Undo only your isolated changes. Stop affected work if recovery is uncertain. Reopen decisions that change requirements or need authority.

   Count distinct fixes checked in this task or its authorized history. Exclude unchanged retries and unavailable gates. Handle independent defects and different requirements separately. If two fixes fail the same observable requirement, identify their shared assumption or name the evidence needed to link them.

   If they share one, use step 3 before a third fix. State the shared assumption, a plausible alternative, their predictions and what distinguishes them. Run the smallest authorized, reversible check with a matching recovery control if one exists. If falsified, revise and recheck as above. If supported, retain the premise provisionally and plan accordingly. If inconclusive or unavailable, name missing evidence, pause dependent fixes and continue independent authorized work.

5. **Audit the win.** Use `git diff --stat`. Compare behavior, outputs, compatibility, security, cost and operations with baseline. Verify again and check protected capabilities separately. Report unavailable gates and halt steps requiring a pass. Name losses and accepted trade-offs.
6. **Challenge unaccepted losses.** Test their premises with feasible authorized trials. Remeasure the whole outcome. Finish with a verified outcome or a demonstrated limit.
7. **Report evidence.** Give results, changes, what survived, gaps and reproduction steps. Separate observations, hypotheses and untested conditions.

## Guardrails

Keep trials isolated and reversible. Respect permissions for credentials, signing, production data, destructive actions, external communication and security controls.

## Reference

Open the [reference](REFERENCE.md) before running checks or testing a trade-off.
