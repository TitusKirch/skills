---
name: create-verification-skill
metadata:
  summary: Validate user journeys and save them in a project-local verification skill.
description: Create or extend a project-local verification skill on explicit request. Start with a representative user journey, validate it against project evidence and preview the exact changes.
allowed-tools:
  - Read
  - Glob
  - Grep
  - Bash(git rev-parse HEAD)
---

# create-verification-skill

On explicit request, read [REFERENCE.md](REFERENCE.md), including [authority](REFERENCE.md#author-authority).

1. **Derive candidates.** Pin `git rev-parse HEAD` and fingerprint relevant working inputs. Start with one representative user-visible journey and control. Add requested or project-priority paths. Trace each field to requirements, docs, scripts, routes, tests or source. Report gaps, contradictions and exclusions.
2. **Validate.** Follow the [journey contract](REFERENCE.md#journeys) and [config](REFERENCE.md#config). Start and stop an isolated local instance by default. Use another target only with named read-only authorization. Tie its URL or artifact, revision or observed identity and time to project evidence. Recheck inputs and identity. Use disposable data and private scratch, and clean up on every exit.
   - Expected result with a rejected control means **pass**. Confirmed contradiction of a current claim means **failure**. Missing prerequisites, access or isolation mean **unavailable**. Stale, ambiguous, mismatched or drifting evidence means **inconclusive**. Continue independent safe probes.
3. **Preview.** Follow [publishing](REFERENCE.md#publishing) for passing journeys. Show the exact destination and content or diff, with exclusions. Preview-only stops here. Follow the attendance rule before writing.
4. **Report.** Give journey and target identities, sources, expected and actual observations, control, verdict and safe replay or next step. Redact secrets and private output. Name writes and cleanup failures. Without a pass and write authority, leave the tree untouched.
