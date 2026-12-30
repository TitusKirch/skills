---
name: supervise-workspace
metadata:
  summary: Gives selected repositories one turn each, then resumes unfinished work in order.
description: Coordinates repository supervisors from a parent folder after one confirmation. Use for several repositories, a workspace queue or sequential upkeep across projects ("mehrere Repos beaufsichtigen", "alle Projekte nacheinander"). Use supervise-repo for a single clone.
allowed-tools:
  - Read
  - Bash(jq:*)
---

# supervise-workspace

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
2. Preflight every checkout and client before [preview](REFERENCE.md#confirmation). Show all gaps, owners and remedies. Launch no model. Stop for preview-only requests. Require one explicit confirmation.
3. Give each repo [one supervisor turn](REFERENCE.md#one-turn) in order before repeats. Keep groups intact. Run unattended. Report a blocker once and continue authorized work immediately, including a covered synthetic rehearsal before waiting. Never ask again.
4. [Resume](REFERENCE.md#recovery) with the same task, charges, limits and deadline. Possible survivors stop dispatch. Never replace failed visits automatically.
5. [Report privately](REFERENCE.md#report). Lead with decisions and unknowns, then totals and every repo. Keep other projects' details out of checkouts, assignments and trackers.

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

## Guardrails

- No issue approval, default-branch merge or release. Stop at independent acceptance unless explicitly ordered for protected delivery to non-default `dev`. Keep all checks.
- Never grant access, write client trust, accept dialogs or confirm bindings. Strictest limits win. Expansion needs another run.
- Preserve ownership of claims, reservations, work and publications. Never auto-unlock or undo others' work.
