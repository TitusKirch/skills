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

On explicit request, start read-only. Read the [reference](REFERENCE.md) and [authority](REFERENCE.md#author-authority).

1. **Find the skill.** Locate the named or discoverable project skill's `SKILL.md` with inline journeys or an explicitly linked local map. Resolve aliases and exclude global and external paths. If absent, name `create-verification-skill`. If ambiguous, list candidates. Either case ends without edits.
2. **Audit every journey** and reviewed exception. Pin `git rev-parse HEAD`, working inputs and target identity. Compare with authorized requirements, docs and source. Report coverage gaps for `create-verification-skill`. Recheck identity around probes. Continue independent safe probes.
3. **Separate guidance from behavior.** A changed path preserving its promised result makes guidance stale. Change an expectation only on authoritative evidence of supersession. A confirmed contradiction of a current promise, including a missing promised route, is a product failure. Report the failure without editing that journey or the product. Missing access, permission, setup or isolation means unavailable. Conflicting, insufficient or moving evidence is inconclusive. A pass requires the expected result and a rejected independent control.
4. **Preview.** Show exact asset diffs, evidence and affected IDs, including journeys sharing changed instructions or prerequisites. Propose evidenced drift before live proof if needed. Follow the attendance rule for maintenance confirmation. Audit-only and plan-only end without edits. Retire a journey only with separate authorization, evidence of intentional removal and no replacement path.
5. **Apply on proof.** Before repair, prove each affected path and control on the authorized target. Preserve control strength and purpose independently of observed behavior. Immediately before each write, re-resolve paths and compare asset bytes, inputs and target identity with the confirmed plan. Changes void confirmation. Preserve intervening edits and rebuild the plan. Take no lock. Edit only the skill's verification assets and preserve reviewed exceptions. Recheck affected paths and controls after editing. Partial failure or unavailable revalidation stops writes and leaves scoped edits for inspection without a success claim.
6. **Report in session.** Give evidence, target, guidance, expected and actual results, control and verdict per journey. Flag gaps, unverified paths, remaining checks and cleanup failures. Leave edits uncommitted. Never push, open a PR or write to a tracker. Clean reruns leave the tree untouched.
