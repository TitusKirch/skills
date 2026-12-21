---
name: sync-manifest-links
metadata:
  worker-role: routine
  summary: Keeps package manifest links current across workspaces.
description: Reconciles project, docs, issues, source, chat and changelog URLs in repo-owned package manifests. Use when package links drift or hosted docs move, standalone or under maintain-repo. Plans changes and confirms them before writing.
allowed-tools:
  - Read
  - Edit
  - Glob
  - Grep
  - Bash(jq -er .webUrl)
---

# sync-manifest-links

<skills-outcome>

## Requested outcome

Use the authorized endpoint and any narrower limits. A clear request without an endpoint uses the workflow default. Clarify consequential ambiguity or report the unresolved gate unattended. A merge needs an explicit request or applicable standing grant. Checks, labels, reviews and hand-offs confer no authority.

- **Proposal** — present the plan or preview with no execution or publication.
- **Verified local change** — the change exists locally and applicable checks passed on that tree.
- **Published request** — the forge confirms an open PR or MR for the intended branch and head. Keep an explicit draft as draft.
- **Ready for review** — the open request is non-draft through the workflow authorized to make it ready.
- **Ready for merge** — required checks, reviews, branch rules and mergeability hold on that head. Stop before merging, arming auto-merge or entering a merge queue.
- **Merged revision** — the forge confirms the intended revision merged and names the resulting commit. Armed or queued is pending.

Keep approval, confirmation, branch, CI and merge gates. Stop at this workflow's authorized endpoint and name any remaining gate. Implementers publish drafts. Independent review owns readiness. Report shared-branch and local results in their own terms.

Carry endpoint, limits, gates and progress in trusted task context, authorized calls or the handoff's `Goal`. Revalidate on retry, rework or resume. An issue reference alone conveys no scope. Resolve or report gaps before broader action.

Bind each merge to the assessed request, base and full head with a revision guard. On movement, report both SHAs and reassess before submission. Exact-head approval needs renewed confirmation. A bounded supervisor grant expressly requesting delivery through `dev` can cover in-scope future revisions after fresh independent acceptance and checks. Unreadable evidence, missing guards and stricter confirmation or attendance rules still govern.

Apply narrowing immediately, notify affected workers and reconcile uncertain writes before retry. Preserve completed work under existing ownership and cleanup rules. Report exceeded limits or unconfirmed compliance. Reversal or expansion needs authority.

Report the endpoint, observed state, evidence and any remaining gate and owner. Name partial work explicitly.

</skills-outcome>

1. **Find the owners.** Require a clean tree including untracked files. Inventory root manifests, workspace members and repo-owned independent packages using `update-deps`' ownership map. Start with `rg --files --hidden` respecting ignores, then follow workspace declarations, globs and exclusions, workspace inheritance and shared build settings. Exclude dependencies, generated files, caches, vendored examples, inert fixtures, submodules, nested Git repos and links outside the repo. Include root packages and edit shared metadata once, at its owner. Open the [reference](REFERENCE.md).
2. **Plan before editing.** Resolve config, derive URLs and inspect each format's published metadata contract. Cover every owned ecosystem with a supported field. Group proposed additions and replacements by file, with field, old value and proposed value. Report unresolved inputs, unsupported fields and dynamic values whose owner could not be established. For edits, get attended confirmation. Standalone writes need an isolated gate and a local commit in the plan.
3. **Apply the confirmed plan.** Use the caller's tree lock if supplied, else take one with [`templates/worklock.sh`](templates/worklock.sh) `id` and `acquire tree <run> manifest-links`. Stop if held or unreadable. Require a successful `heartbeat tree <run>` before writes and release your own lock on every exit. Immediately before applying, recheck tree cleanliness and compare the raw contents of every target and the inputs used to derive the plan. A change invalidates confirmation. Stop the write and show the revised plan for confirmation. Use format-aware edits and validate the resulting manifests, preserving unrelated values and syntax. A partial failure stops the step with affected paths and the readable, uncommitted diff.
4. **Gate and report.** Under `maintain-repo`, return the diff and holds for its gate and commit. Standalone, verify in the runner and commit locally via **Optional** `atomic-commit`. A red or unavailable gate or missing committer leaves the diff uncommitted. Report why.

**Unattended** (`attended: false`), announce and fill missing links. Apply the same limit on an explicit fill-only request. Hold replacements of set URLs, including inherited values. Return the held items for the schedule log. Hold the whole step if it cannot enforce the limit.

<skills-plan>

## Presenting the plan

Whatever this skill puts in front of a human to decide on — a plan, a preview, a candidate list, a
findings report — is read **once, in a terminal**, so **every part of it renders on arrival**.

- **Never fold it behind a control.** A terminal cannot open `<details>`/`<summary>`, a tab or a
  "show more": only the summary line prints, and the human confirms a plan whose body never
  reached them.
- **Shorten instead of hiding.** Show every item that needs a decision, each with a visible id and
  its effect. Group the rest by something the reader already thinks in (kind, verdict, ecosystem)
  with a count and a reason, and name the command that shows them in full.
- **This binds the message, not the files it writes.** A `<details>` block in a README, an issue,
  a pull request or a docs page renders in a browser and is fine there.

</skills-plan>

<skills-tldr>

## Leading the report

The report this skill ends with is read **once, in a terminal**, so it **opens with its result**:
a `## TL;DR` section before every other heading — `## Kurzfassung` in a German run — holding, in a
few lines:

- **the counts**, per group, in the words the groups below use, with the total stated;
- **what the run acted on**, or proposes to — or that it acted on nothing;
- **the decision asked for**, said plainly, or **no decision needed**;
- **whatever the run could not establish** — a check that never ran, a list it could not read —
  because a reader who stops here must not leave with a picture the rest would correct.

**The lead opens the detail, it does not replace it.** Every item that needs action renders in full
below. A group that needs none may be counted with its reason and the command that lists it.
**"Nothing found" is a result too:** one line, naming the scope that was searched. The `tldr`
skill fixes the same opening for the summaries it writes on request.

</skills-tldr>
