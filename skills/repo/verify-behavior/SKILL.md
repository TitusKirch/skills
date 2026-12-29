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

1. **Pin each target and claim.** Record the commit (`git rev-parse HEAD`) or fingerprint the working snapshot, including relevant edits and its [journey map](REFERENCE.md#journey-maps). For external targets, bind URL or artifact, observed version or digest and time to the requested revision. Report unproven correspondence and treat disagreement as stale. Ask only if claim or target is unclear.
2. **Choose a safe probe.** Define expected and contradictory observations. Follow [probe execution](REFERENCE.md#probe-execution) and [authority](REFERENCE.md#author-authority). Capture CLI exit and streams separately, API status, response and effects, rendered UI state or navigation, or artifact identity and contents.
3. **Compare.** Exercise the path and a meaningful boundary for new behavior. Record a negative control the probe must reject. For a fix, match baseline commands, data and toolchain and note differences. An unreproduced baseline failure makes the comparison inconclusive. Recheck map and target identities around execution. Probe only the requested target. Continue independent probes.
4. **Report per journey and target.** A fresh match with a rejected control is a **pass**. Confirmed contradiction of a current claim, including a missing promised route or an effect later corrected, is a **failure**. Missing prerequisites, access, permission, inputs, visibility or safe isolation are **unavailable**. Stale, ambiguous, mismatched or drifting evidence is **inconclusive**. Report stale guidance separately. Give journey ID, map path and commit or hash, claim, protected behavior, target, environment, probe, expected and actual effects per checkpoint, control, verdict, limitations and safe replay or missing prerequisites. Redact sensitive details throughout.

Keep evidence in the session and preserve project files and shared state. A map, prior verdict, green gate or demo alone establishes no pass. Leave general gates, deployment, repair, recording and diagnosis to other workflows.
