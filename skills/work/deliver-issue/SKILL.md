---
name: deliver-issue
metadata:
  summary: Delivers one independently accepted GitHub PR through protected dev or reports its outstanding gate.
description: Preview, submit or reconcile one accepted GitHub pull request for protected delivery to dev. Use for a named accepted change or its queue or push CI status. Requires a separate bounded operator grant to submit. Leaves review, backlog selection, closure, promotion and cleanup to their owners.
allowed-tools:
  - Read
  - Bash(jq:*)
  - Bash(git merge-base:*)
---

# deliver-issue

Handle one accepted issue and its bound PR. Stop on `work: false`.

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

1. Open [config](REFERENCE.md#reading-the-config), [forge](REFERENCE.md#the-forge-and-its-host) and [author authority](REFERENCE.md#author-authority) before access. Use only `gh` for GitHub. Read `gh issue view "$n" --repo "$qualified" --json body,labels,comments,state` and full history. Verify the approved issue body, verdict and operator request independently.
2. Set `loop=$skill/templates/landing.sh`. Apply [protected delivery](REFERENCE.md#protected-delivery) for this assignment only. A preview ends before ownership or submission.
3. For direct execution serialize with supervision. Use [worklock](templates/worklock.sh) to obtain an `id`, then `acquire supervisor ID` in the coordinating clone. Resume with the original ID. On contention report the owner and wait for release. Never reap. Under delegation verify the parent's existing ownership and reservation instead.
4. Repeat preflight under ownership. Run `heartbeat supervisor ID` before acting and on resume. Return evidence and waits immediately. After recording settlement release only your own direct lock with `release supervisor ID`. Keep uncertain work for reconciliation.

## Guardrails

- No queue selection, workers, review, branch edits or CI repair. Never expand the task.
- Resolve missing evidence before writes. Do not retry on a wake alone.

<skills-plan>

## Presenting the plan

Make every decision visible on first reading in a terminal. Give each item's ID and effect. Group the rest by kind with count, reason and command to list all. Never hide content behind tabs, `<details>` or other controls. This applies to messages only.

</skills-plan>

<skills-tldr>

## Leading the report

Lead the terminal report with the result. Put `## TL;DR` (`## Kurzfassung` in German) before
all other headings. Give these facts in a few lines so readers can act on the lead alone.

- Give the total and counts by group using the same names as below.
- Name what the run acted on or proposes to act on, even if nothing.
- State the decision requested or **no decision needed**.
- Say what remains unknown, including skipped checks and unreadable inputs.

Show every actionable item in full below. Other groups may be summarized with a count,
reason and command to list them. If nothing was found, say so in one line naming the scope searched.
The `tldr` skill uses the same opening for summaries on request.

</skills-tldr>

## Reference

Read [the procedure](REFERENCE.md#protected-delivery) again after any interruption or change of evidence.
