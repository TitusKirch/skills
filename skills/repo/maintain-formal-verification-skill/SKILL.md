---
name: maintain-formal-verification-skill
metadata:
  summary: Find gaps between local formal checks and production code, then preview verified repairs.
description: Audit an existing project-local formal model, proof or invariant check for drift. Use for “does the model still cover our retries?”, “review the proof after this change” or “formale Prüfung aktualisieren”. Keep check creation and ordinary verification journeys separate.
allowed-tools:
  - Read
  - Glob
  - Grep
  - Bash(git rev-parse HEAD)
---

# maintain-formal-verification-skill

Start read-only. Read [authority](REFERENCE.md#author-authority) and [config](REFERENCE.md#config) before inspecting project evidence. Use existing project evidence and the local checker. Require no migration or new manifest.

1. **Identify the check.** Resolve the named or discoverable local check, following aliases only inside the project. If missing or ambiguous, report candidates or gaps and stop. For each property recover its intended guarantee, assumptions, production mapping, checker version, invocation, inputs, bounds and independent negative control. Find the last verified revision from evidence tying those inputs and a successful result to that exact source. Neither recency nor a green check establishes that baseline.
2. **Trace production changes.** Pin `git rev-parse HEAD`, staged, unstaged and relevant untracked inputs, dependencies and verification assets. Compare the verified snapshot with this exact tree. Follow callers and dependencies beyond the diff. For each changed state, guard, retry or effect, trace a reachable path to its model transition and back. Check assumptions against the implementation. Cite source locations, evidence and uncovered paths per property. Leave unrelated edits alone.
3. **Compare model and product** under [probe rules](REFERENCE.md#probes). Report coverage and product evidence independently.
   - **Coverage.** A reachable retry missing from the model proves drift even if the checker passes. Also check whether the model admits impossible paths. An unmatched model counterexample alone cannot establish a product defect.
   - **Product.** Replay witnesses against production code. Two effects for one request where only one is permitted establish failure when reproducible, even alongside drift. Explain any missing link.
   - **Limits.** Flag missing history, controls, permissions or tools and conflicting or moving evidence. Continue independent checks. Withhold affected conclusions. Scope any pass to the demonstrated mapping, inputs, assumptions and bounds with a rejected control.
4. **Preview** the exact redacted verification diff, evidence, affected properties and shared dependents. Audit-only and plan-only requests stop before writes. Require confirmation of that plan. Skip unconfirmed changes unattended. Retire only on separate authority with proof of removal and no replacement.
5. **Repair only proven drift.** Validate the proposed change and controls in scratch first. Preserve guarantees, reviewed exceptions, bounds and control strength. Never change product code or hide a violation. Before each write re-resolve paths and compare bytes, inputs and source identity against the approved plan including prior applied steps. Any mismatch voids approval. Stop, preserve all edits and seek fresh confirmation after replanning. Take no lock. Edit only confirmed verification assets. Rerun affected checks and controls. On partial failure or unavailable recheck halt writes, leave work for inspection and withhold success.
6. **Report in session.** Lead with the result. Give redacted findings per property, source locations, revisions and working changes, expected and actual traces, check and control results, changes made, unchecked assets, residual gaps and cleanup failures. Leave edits uncommitted. Never push, open requests or update trackers. A clean repeat proposes no edits.

Use [REFERENCE.md](REFERENCE.md) before probes, previews and reporting.
