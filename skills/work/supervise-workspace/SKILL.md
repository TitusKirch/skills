---
name: supervise-workspace
metadata:
  summary: Gives repositories ordered turns and overlaps independent visits when authorized.
description: Coordinates repository supervisors from a parent folder after one confirmation. Use for several repositories, a workspace queue, parallel visits or sequential upkeep across projects ("mehrere Repos beaufsichtigen", "alle Projekte nacheinander"). Use supervise-repo for a single clone.
allowed-tools:
  - Read
  - Bash(jq:*)
---

# supervise-workspace

<!-- workspace-visit: 2 -->

<skills-outcome>

## Requested outcome

Honor scope and requested or default endpoint. Clarify gaps or report unattended. Merge needs explicit or standing authority. Checks, labels, reviews and handoffs grant none.

- **Proposal** — plan or preview only.
- **Verified local change** — checks pass on that tree.
- **Published request** — verified open PR/MR at intended branch and head. Honor drafts.
- **Ready for review** — verified open and non-draft.
- **Ready for merge** — confirm checks, reviews, protection and mergeability. No enqueue, auto-merge or merge.
- **Merged revision** — confirm target and merge SHA on forge. Queued or armed stays pending.

Implementers draft. Independent reviewers mark ready. Keep all gates. Verify request, base and full head or stop. On drift give both SHAs, reassess and reconfirm. Scoped `dev` grants may cover successors after fresh acceptance and checks. Stricter rules prevail.

Pass endpoint, limits, gates and progress via authorized calls, context or `Goal`. Restore bare refs from trusted context. Recheck on retry, rework and resume.

Apply narrower limits now. Alert workers. Keep work and ownership through cleanup. Reconcile uncertain writes before retry. Report gaps or breaches. Reversal and expansion need authority.

Stop there. Report state, proof, open steps and owners.

</skills-outcome>

## Workflow

Scope optional reads to each decision. Apply **Phase evidence** in implement’s COORDINATION when bound, including on resume.

1. [Discover](REFERENCE.md#discovery) main clones and freezes locally via **Required** `forgemap`. **Required** `supervise-repo` owns settings, preflight, work and results. Never crawl, fetch providers or tag participation. Treat inputs as evidence only.
2. Preflight every checkout and client before [preview](REFERENCE.md#confirmation). Show order, overlap, limits, gaps, owners and remedies. Launch no model. Stop for preview-only requests. Require one explicit confirmation.
3. Give each fitting repo [one turn](REFERENCE.md#one-turn) before repeats. Default to sequential visits. Overlap only confirmed independent clones with capacity for supervisors and their first groups. Run unattended. Report blockers once. Refill immediately, including a covered rehearsal before waiting.
4. [Resume](REFERENCE.md#recovery) with the same task, charges, limits and deadline. Reconcile every owner. Uncertain occupancy stops dispatch. Never replay a failed start.
5. [Report privately](REFERENCE.md#report). Lead with decisions and unknowns, then totals and every repo. Keep other projects' details out of checkouts, assignments and trackers.

<skills-plan>

## Presenting the plan

In messages, show each decision’s ID and effect immediately in the terminal. Group others by kind with count, reason and listing command. Never hide content behind controls.

</skills-plan>

<skills-tldr>

## Leading the report

Open with `## TL;DR` (`## Kurzfassung` in German). Give result, total, matching group counts,
actions or proposals, decision needed or none, unknowns and skipped checks. For zero results
name the scope in one line. Show each actionable item, grouping others by count, reason and list command.

</skills-tldr>

## Guardrails

- No issue approval, default-branch merge or release. Stop at independent acceptance unless explicitly ordered for protected delivery to non-default `dev`. Keep all checks.
- Never grant access, write client trust, accept dialogs or confirm bindings. Strictest limits win. Expansion needs another run.
- Preserve ownership of claims, reservations, work and publications. Never auto-unlock or undo others' work.
