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

Check the outcome and protected behavior. Ask only if the claim or target remains unclear.

## Workflow

1. **Identify the claim and target.** Write down the expected observation and a result that
   would contradict it. Give each local, preview and published target its own result. Pin the
   commit (use `git rev-parse HEAD` for the checkout head) or fingerprint the working snapshot,
   including relevant uncommitted inputs. For an
   external target, record the URL or artifact identity, observed version or digest, and time.
   Establish that these identify the requested revision. Recheck mutable identities around
   the probe. Repeat on the requested target if it moved and the repeat is safe.
2. **Choose the smallest safe probe.** Capture CLI exit status and streams separately. For
   APIs, check status, response and relevant effects. For a UI, exercise the rendered path and
   check state or navigation. For a release, inspect the retrieved artifact's identity and
   contents. Use existing route maps, selectors or manifests to locate the observation.
   Establish authority and isolation before probing.
3. **Run and compare.** For a defect, repeat the same probe on a comparable baseline when
   available. Record differences in environment or data. If the failure cannot be reproduced,
   give the current verdict and mark the fix comparison inconclusive. For new behavior,
   exercise the requested path and a meaningful boundary. Use a negative control that the
   probe should reject, such as a known invalid input or mismatched artifact in scratch.
   Record the control's outcome. An assertion that also passes the control cannot show success.
4. **Report each verdict.** A matching, discriminating observation on the requested target
   is a **pass**. A valid contradiction is a **failure**, including a confirmed missing route
   promised by the claim. Missing access, permission, inputs or a safe runner makes verification
   **unavailable**. Stale, mismatched, ambiguous or drifting evidence is **inconclusive**
   unless it directly disproves the claim. Include the claim and protected behavior, target
   identity, environment, probe, expected and actual results, verdict, limitations and safe
   replay steps. Redact secrets and sensitive output, including in the replay recipe.

## Guardrails

Repository gates retain their own requirements. A passing gate or demo alone supplies no
behavior verdict. Keep the report in the session. Preserve the user's tree and shared state.
Leave deployment, production mutation, code repair, credential expansion, recording and diagnosis
outside this workflow.

When a probe needs repository execution, dependencies or an external observation, open
[REFERENCE.md](REFERENCE.md) to establish the execution boundary. Read the
[author-authority rule](REFERENCE.md#author-authority) before interpreting external evidence.
