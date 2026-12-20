---
name: create-verification-skill
metadata:
  summary: Validate user journeys and save them in a project-local verification skill.
description: Create a project-local verification skill from evidence in the project. Use on an explicit request to capture verified user journeys or add verified journeys to that skill. Start with a representative feature and preview the exact project-local changes after validation.
allowed-tools:
  - Read
  - Glob
  - Grep
  - Bash(git rev-parse HEAD)
---

# create-verification-skill

On an explicit request, read [REFERENCE.md](REFERENCE.md) and its [authority rules](REFERENCE.md#author-authority) before planning.

1. **Derive candidates.** Pin the checkout commit with `git rev-parse HEAD` and fingerprint relevant working-tree inputs. Start with one representative user-visible feature and a meaningful control. Add paths the user names or the project identifies as important. Trace every prerequisite, public entry point, action, expectation, control and cleanup responsibility to project requirements, docs, scripts, routes, tests or source. Report gaps, contradictions and exclusions.
2. **Validate.** Follow the [shared format and probe rules](REFERENCE.md#journeys) and [config](REFERENCE.md#config). Default to an isolated local instance you start and stop. Use an alternate target only when named and authorized for read-only observation. Bind that target's URL or artifact, revision or observed identity, and time to the project evidence. Recheck mutable inputs and target identity. Use disposable data and private per-run scratch for all captures and clean up on every exit.
   - Compare fresh observations with the expectation and the control. A discriminating match is a **pass**. A confirmed contradiction of a current claim is a **failure**. Missing prerequisites, access or isolation mean **unavailable**. Stale, ambiguous, mismatched or moving evidence means **inconclusive**. A control that also passes voids success. Continue independent safe probes.
3. **Preview.** With passes, follow [Publishing](REFERENCE.md#publishing). Show the exact destination and new content or diff, and list excluded candidates. A preview-only request stops here. Apply the attended or unattended confirmation rule before any project write.
4. **Report.** Give the journey and target identity, evidence sources, expected and actual observations, control, verdict and safe replay or next step. Redact secrets and private output. Name the files written and any cleanup failure. With no pass or write authority, leave the project untouched.
