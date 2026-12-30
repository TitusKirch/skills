---
name: verify-behavior
metadata:
  summary: Verify a user-visible claim on a specific revision, environment or artifact.
description: Verify a user-visible claim through its CLI, API, UI or release artifact. Use for "verify this fix", "does this work in preview?", "check the published output" or "prüfe, ob das jetzt funktioniert". Report observed behavior and a replayable probe.
allowed-tools:
  - Read
  - Glob
  - Grep
  - Bash(git rev-parse HEAD)
---

# verify-behavior

1. **Pin each target and claim.** Record commit (`git rev-parse HEAD`) or snapshot fingerprint including edits and [journey map](REFERENCE.md#journey-maps). Bind external URL or artifact, observed version or digest and time to the requested revision. Flag uncertain matches and stale mismatches. Ask only for unclear claims or targets.
2. **Choose a safe probe.** Define expected and contradictory observations. Follow [probe execution](REFERENCE.md#probe-execution) and [authority](REFERENCE.md#author-authority). Capture CLI exit and streams separately, API status, response and effects, rendered UI state or navigation, or artifact identity and contents.
3. **Compare.** For new behavior exercise the path and a boundary. Record a negative control to reject. For fixes match baseline commands, data and toolchain, flag differences and mark unreproduced failures inconclusive. Check map and target identities before and after. Retry safely only on the requested target. Skip unavailable probes and continue independent ones.
4. **Report per journey and target.** Fresh match with rejected control → **pass**. Disproved current claim, missing promised route or an effect later corrected → **failure**. Missing prerequisites, access, permission, inputs, visibility or isolation → **unavailable**. Stale, ambiguous, mismatched or drifting evidence → **inconclusive**. Report stale guidance separately. A safe one-off probe can judge the independently established claim. Give each claim's verdict, gaps and stable in-session locator. Cite shared details once by claim. Include journey ID, map path and revision, protected behavior, target fingerprint, environment, inputs, expected and actual effects per checkpoint, control result and safe replay or missing prerequisites. Redact sensitive details.

On follow-up compare original and current code, data, fixtures, dependencies and environment. Link unchanged observations at their original revisions and explain why they apply. Highlight fresh results. Repeat all affected or uncertain probes safely. Flag inaccessible evidence and recheck inputs before reporting.

Keep evidence in the session and preserve project files and shared state. A map, prior verdict, green gate or demo alone establishes no pass. Leave general gates, deployment, repair, recording and diagnosis to other workflows.
