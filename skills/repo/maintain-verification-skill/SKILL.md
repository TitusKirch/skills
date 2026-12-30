---
name: maintain-verification-skill
metadata:
  summary: Audit project verification journeys for drift and repair confirmed stale guidance.
description: Audit an existing project-local verification skill on explicit request. Check journeys against requirements and authorized observations. Repair confirmed stale guidance.
allowed-tools:
  - Read
  - Glob
  - Grep
  - Bash(git rev-parse HEAD)
---

# maintain-verification-skill

Read [REFERENCE.md](REFERENCE.md) and [authority](REFERENCE.md#author-authority). Start read-only.

1. **Locate** the named or discoverable project skill's `SKILL.md` or linked local map. Resolve aliases and exclude global and external paths. If absent, name `create-verification-skill`. If ambiguous, list candidates. Either ends read-only.
2. **Audit each journey** and reviewed exception against authorized requirements, docs and source. Pin `git rev-parse HEAD`, working inputs and target identity. Recheck identity around probes and each sequence's steps, guarantees and control. Continue independent safe probes. Report gaps for `create-verification-skill`.
3. **Classify.** A changed path with the promised result makes guidance stale. Require authoritative supersession to change expectations. A confirmed contradiction, including a missing promised route, is a product failure. Report it without editing the journey or product. Missing access, permission, setup, isolation or visibility means unavailable. Conflicting, insufficient or moving evidence is inconclusive. Pass requires every expected result and rejection of an independent control.
4. **Preview.** Redact exact asset diffs and evidence. List affected IDs, including shared instructions or prerequisites. Propose evidenced drift before live proof if needed. Follow the attendance rule for maintenance confirmation. Audit-only and plan-only end here. Retire only with separate authorization, evidence of intended removal and no replacement.
5. **Apply on proof.** Validate affected paths and controls on the authorized target before and after repair. Preserve independent control strength and purpose. Before each write, re-resolve paths and compare bytes, inputs and target with the confirmed plan. Changes void confirmation. Preserve intervening edits and replan. Take no lock. Edit only verification assets and preserve reviewed exceptions. Partial failure or unavailable recheck halts writes, leaves edits for inspection and voids success.
6. **Report in session.** Give redacted evidence, target, guidance, expected and actual results, control and verdict per journey. Flag unchecked paths and pending checks. Leave edits uncommitted. Never push, open PRs or write to trackers. Clean reruns change nothing.
