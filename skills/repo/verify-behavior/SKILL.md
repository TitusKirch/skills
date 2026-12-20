---
name: verify-behavior
metadata:
  summary: Verify a user-visible claim on a specific revision, environment or artifact.
description: Verify a specific user-visible change by exercising its CLI, API, UI or release artifact. Use for "verify this fix", "does this work in preview?", "check the published output", or "prüfe, ob das jetzt funktioniert". Report the observed behavior with a replayable probe. For a general repository gate, a demo recording or root-cause diagnosis, use the workflow for that task.
allowed-tools:
  - Read
  - Glob
  - Grep
  - Bash(git rev-parse HEAD)
---

# verify-behavior

## Workflow

1. **Pin the target and select the claim.** Give each checkout, preview or artifact its own
   result. Pin the commit (`git rev-parse HEAD`) or fingerprint the working snapshot with
   relevant uncommitted inputs. Read any [journey map](REFERENCE.md#journey-maps) from that
   source and include it in the snapshot fingerprint. For an external target, bind the URL
   or artifact, observed version or digest and time to the requested revision. Record the map
   revision beside it. Name unproven correspondence as a limitation and treat disagreements
   as stale. Ask only where the claim or target remains unclear.
2. **Choose a safe probe.** State the expected observation and what would contradict it.
   Follow [Probe execution](REFERENCE.md#probe-execution) and [Author authority](REFERENCE.md#author-authority).
   Capture CLI exit and streams separately. Check API status, response and effects. Exercise
   the rendered UI path and observe state or navigation. Inspect release artifact identity
   and contents. Use route maps, selectors or manifests to locate the observation.
3. **Run and compare.** Exercise the requested path and a meaningful boundary for new behavior.
   Record a negative control the probe should reject. A control that also passes voids success.
   For fixes, repeat the probe on a comparable baseline when available, record environment
   or data differences and mark the fix comparison inconclusive if the failure cannot be
   reproduced. Recheck mutable map and target identities around execution. Repeat affected
   probes only on the requested target and when safe. Skip dependent probes when a prerequisite
   is unavailable and continue independent safe probes.
4. **Report per journey and target.** A fresh discriminating match is a **pass**. A confirmed
   contradiction of a current claim is a **failure**, including a confirmed missing promised
   route. Missing prerequisites, access, permission, inputs or safe isolation are **unavailable**.
   Name what's missing and what enables safe replay. Stale, ambiguous, mismatched or unresolved
   moving evidence is **inconclusive**. Report stale guidance separately. It establishes
   neither pass nor failure. A safe one-off probe can judge the same independently established
   claim. State the journey ID, map path and commit or content hash, claim, protected behavior,
   target identity, environment, probe, expected and actual observations, control result, verdict,
   limitations and safe replay steps. Redact sensitive details, including in replay.

Keep evidence in the session. A map, prior verdict, green gate or demo alone establishes no
pass. Preserve project files and shared state. Leave deployment, repair, recording and diagnosis
to their own workflows.
