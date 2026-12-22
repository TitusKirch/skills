---
name: maintain-repo
metadata:
  summary: Reports GitHub alerts and runs upkeep in order, checking each change before committing.
description: Runs the maintenance skills in order, from GitHub alert reporting, dependencies and config through manifest links and docs, each with its own plan and confirmation. Requires a green gate and commit between changing steps. Reconciles existing files, reports once and never pushes. Opt-in schedules support status, due-only and forced steps. Use on an explicit request for repository upkeep, maintenance or housekeeping, such as "maintain this repo", "run the upkeep" or "Repo pflegen".
allowed-tools:
  - Read
  - Glob
  - Grep
  - Bash(jq:*)
  - Bash(git --no-optional-locks status:*)
  - Bash(git rev-parse:*)
  - Bash(git for-each-ref:*)
  - Bash(git rev-list --left-right --count @{upstream}...HEAD)
  - Bash(git log --oneline @{upstream}..HEAD)
---

# maintain-repo

Run an ordered upkeep pass on explicit request. Each skill owns its edits. The pass owns the clean tree, gate, commit and report. Resolve committed HEAD first. Stop if `maintainRepo: false`.

For manual and scheduled work, apply the selected worker’s GitHub rule before your own reads too — `triage-security` for alerts, **The forge and its host** in `merge-deps` for requests, `update-deps` for Actions, `atomic-commit` for badges, `sync-manifest-links` for manifest URLs and `write-contributing` for all lookups including branch, private reporting and required PR checks. Use only `gh`, including shipped readers. Carry verified destination and account across workers. Report conflicts or failure and hold that operation. Never switch tools or accounts.

<skills-outcome>

## Requested outcome

Honor the requester's endpoint and limits. Default to the workflow endpoint. Clarify material ambiguity or report it unattended. Merge requires an explicit request or scoped standing grant. Checks, labels, reviews and hand-offs confer no authority.

- **Proposal** — present the plan or preview with no execution or publication.
- **Verified local change** — the change exists locally and applicable checks passed on that tree.
- **Published request** — the forge confirms an open PR or MR for the intended branch and head. Keep an explicit draft as draft.
- **Ready for review** — the open request is non-draft through the workflow authorized to make it ready.
- **Ready for merge** — required checks, reviews, branch rules and mergeability hold on that head. Stop before merging, arming auto-merge or entering a merge queue.
- **Merged revision** — the forge confirms the intended revision merged and names the resulting commit. Armed or queued is pending.

Keep approval, confirmation, branch, CI and merge gates. Implementers publish drafts. Independent reviewers mark ready. Report shared-branch and local results as such.

Carry endpoint, limits, gates and progress in authorized calls, task context or handoff `Goal`. Recover scope from trusted context for a bare issue ref. Revalidate on retry, rework or resume. Resolve or report gaps before broader action.

Guard the assessed request, base and full head. Stop if evidence is unreadable or a guard is missing. On head movement report both SHAs, reassess and renew exact-head confirmation. Explicit bounded `dev` delivery can cover in-scope successors after fresh independent acceptance and checks. Keep stricter confirmation and attendance rules.

Apply narrower limits at once. Notify affected workers and reconcile uncertain writes before retry. Preserve completed work under ownership and cleanup rules. Report exceeded limits or unconfirmed compliance. Reversal or expansion needs authority.

Stop at the authorized endpoint. Report state, evidence, partial work and remaining gate owners.

</skills-outcome>

## The pass

| Step               | Skill                                   | Request                                                    |
| :----------------- | :-------------------------------------- | :--------------------------------------------------------- |
| Security alerts    | **Optional** `triage-security`          | Report existing GitHub alerts and coverage only            |
| Bot requests       | **Optional** `merge-deps`               | Assess and merge dependency bot requests                   |
| Dependencies       | **Optional** `update-deps`              | Update in the default range and report holds               |
| Skills config      | **Optional** `tituskirch-skills-setup`  | Reconcile drift and offer undecided features               |
| Manifest links     | **Optional** `sync-manifest-links`      | Reconcile package links from config and local Git metadata |
| Agent instructions | **Optional** `write-agent-instructions` | Reconcile, migrate or compact                              |
| Contributor guide  | **Optional** `write-contributing`       | Reconcile                                                  |
| README             | **Optional** `compact-readme`           | Compact a grown README                                     |
| Docs               | **Optional** `write-docs`               | Reconcile                                                  |

Run selected steps in table order. Keep [alert reporting](REFERENCE.md#step-catalogue) in this session. Use the bot step’s standalone advisory fallback if triage is unselected or uninstalled.

Skip uninstalled skills. [Check each step's signal](REFERENCE.md#step-catalogue), report missing files and scaffold through the named skill only on request. Stop if no step can run.

Run selected steps under the narrower of the request and config. Ask or hold if a step cannot honor it.

For requested product checks or upgrades, use [installed product skills](REFERENCE.md#product-skills) within the authorized work. A standalone product request runs only that operation. Discovery creates no work or schedule entries.

## Scheduled upkeep

The ordinary pass ignores the schedule and log. For scheduled requests require `--check maintenance` and use [the scheduler](REFERENCE.md#schedule).

| Request                                             | Action                                                             |
| :-------------------------------------------------- | :----------------------------------------------------------------- |
| "what is due", "maintenance status", "was steht an" | Run `sh "$skill/templates/schedule.sh" status` and show its output |
| "run what is due", "due only", "nur was fällig ist" | Run exactly the due steps                                          |
| "run update-deps now", "force write-docs"           | Run that step regardless of due status                             |

The model-free `check` uses the clock, log and local Git history. Start a due-only run on exit `0`. Exit `10` means nothing due. Report any other exit as unknown and stop before a step. Only a schedule committed at `HEAD` can make a step due.

For due-only and forced runs, [record](REFERENCE.md#the-run-log) each attempted step immediately. A due skill that is off or missing is `held`, even if none can run. Skip recording for plan-only runs. The log lives in the Git common dir, shared by worktrees and scoped to the base.

With `TITUSKIRCH_SKILLS_UNATTENDED=1`, scheduled runs pass "merge nothing" to `merge-deps`, "no majors" to `update-deps`, and "fill missing links only" to `sync-manifest-links`. These limits hold even where config permits more. Pass an explicit forge target only to calls for its selected repository role. Hold a step entirely if it cannot apply its limit. Record held work once with `--note` and surface it in status and the report.

## Steps as workers

Run here or delegate only through [Herdr](REFERENCE.md#steps-as-workers).

## Workflow

### 1. Preflight — read-only

- **Check dependencies and resolve config** using [the preflight reader](REFERENCE.md#reading-the-config). Show the source of `pr.base`. If unresolved, name the remote branches and ask or hold unattended.
- If `maintainRepo.schedule` is unset, say once _"`maintainRepo.schedule` is an opt-in feature this repo has not decided — `tituskirch-skills-setup` offers it."_ Continue on defaults without asking or writing. Include the notice in unattended reports.
- **The tree is clean.** Ask Git for untracked files explicitly. Stop and name any modified or untracked file.
- **Measure the local base against its remote** using the [preflight recipe](REFERENCE.md#preflight). Plan to pull first if behind. Skip bot requests if ahead or unknown and report why. Stop if diverged.
- **Find the gate command and a runner** using the [gate contract](REFERENCE.md#running-the-repos-checks). State in the plan if no gate is declared or if the gate is unavailable, with the missing capability.
- **Which steps can run, and as what** — installed, and with something to reconcile ([step catalogue](REFERENCE.md#step-catalogue)). Name the instructions step as a migration where it must create `AGENTS.md` from another client’s file.
- **Optional** `atomic-commit` owns commits. If unavailable, end after the first changing step.
- **Who runs each step** — apply [worker preflight](REFERENCE.md#before-the-plan-is-confirmed) before any delegation or claim.

### 2. Plan the pass

Show the branch and its state (only known locally without a fetch), the gate and its availability, and each step's runner or skip reason. Include any requested product operation, its target and its limits.

- **What happens without another yes.** Show each step's authority and requested limits. Dependency merges require the ceiling committed on each pushed target. Show the confirmation policy and report-only targets.
- **What this confirmation covers.** The steps, and **the commit after each step whose gate is green**. It covers no skill's own plan — each still shows its own and waits wherever its own rules make it wait.
- **Where the commits go.** The local base branch, unpushed. Where that branch takes no direct push, the way on is the user's: branch off and open a pull request — said here, not found out afterwards.
- **Where the pass can first stop** — the first step that changes the tree with no skill to commit it, or with no gate to check it.

One confirmation starts the pass.

**Plan-only triggers** — "just show me", "dry run", "plan only", "nur den Plan", "nichts ausführen": print the pass plan, run no step.

### 3. Run the steps, one at a time

Recheck the base, HEAD settings and scheduled scope before step 1 and after switches, pulls and commits. Replan on drift. Require `--check write` before writes and `--check verify` before gates. Keep [reservations](REFERENCE.md#steps-as-workers) for workers and checks.

Before bot requests, recheck the base. Pass `merge-deps` this run’s Dependabot result, including unknown. For bot requests, see `sh "$skill/templates/work-loop.sh" task help`. Announce limits and carry the task ID across retries and workers. Exhaustion stops only the admissions or submissions it governs. Continue authorized assessments at the merge ceiling and run other authorized steps, including `update-deps`.

For each step that runs:

1. **Pass the scoped request and all limits** to each step or delegated product operation, here or via its [worker](REFERENCE.md#starting-and-reading-a-worker). Pass the upkeep branch for bot requests and any inherited tree lock for manifest links. Return local edits to the caller for its gate and commit. Forward plans and confirmations unchanged. Continue after a decline if the tree is clean.
2. **Gate every changed tree**, even after a worker. Use [`templates/verify-run.sh --tree`](templates/verify-run.sh) or an equivalent runner record. Reuse a green result only if it records this exact tree's source identity, the same gate command, a runner and exit 0. Otherwise rerun.
3. **Green → commit the step** once through **Optional** `atomic-commit`, under the pass's confirmation. If unavailable, end here with the edits uncommitted.
4. **Continue only with a clean tree and exactly the pass's commit.** A declined, failed, partial or unexpected commit, or any leftover file, stops the pass.
5. **Record** the result, commits and holds for the report. For due-only or forced runs, [log the step outcome](REFERENCE.md#the-run-log). Keep product tooling gaps in the report only.

Only `merge-deps` changes the forge. It handles requests targeting the pass’s branch. Report requests for other branches and leave them for standalone `merge-deps`. After a merge, pull and gate the base to verify the combined tree.

### 4. Stop — and leave it readable

- A red or unavailable gate after edits leaves the diff uncommitted. Report the reason and paths. Keep the runner boundary; leave the work in place.
- A red gate after a merge leaves it on the forge. Name the requests and the base that is red.
- A partial, declined, failed or unexpected commit stops the pass. Name what landed and what is in the tree. An unfinished step also stops.
- A declined plan that left a clean tree, or a step switched off in config, lets the pass continue.

For planned dependency escalation, hand failures to a second worker only on [authorized retry](REFERENCE.md#escalation). Its failure stops even with a clean tree, including a bot request whose own head verified red again. Name the request, head and failed check. A missing or malformed worker result stops immediately.

A stopped pass runs no later step.

### 5. Report

[Report once](REFERENCE.md#the-report). Include safe alert totals and gaps, each step’s outcome and commits, reasons for holds or skips, other bot targets, missing files and scaffold skills. State how many commits the base is ahead and that nothing was pushed.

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

- **Manual only.** Start a pass on an explicit request, never because the repo looks due. A scheduler asking for **due only** after the check exited `0` is such a request — the schedule it reads is one a human committed.
- **The schedule is opt-in and narrows only**: unattended, merges, majors and manifest URL replacements are held.
- **None of the steps' work is done here.** A missing skill is a skipped step, never a hand-rolled one; a worker that cannot be started is a skipped step, never this session in its place.
- **A step's confirmation is the human's.** Never answer it, never widen what a skill decides — and never let the pass's own yes stand in for one. Attended workers need a visible terminal for confirmation. A limit the request states is the exception in one direction only: it narrows.
- **The pass commits; a step's skill under it does not.** One commit per step, after a green gate, under the confirmation the plan asked for.
- **No gate, no commit.** Red stops the pass; unavailable stops it too, and is never answered by running the checks on the host.
- **Never push, never open a pull request.** A merge happens only inside `merge-deps`, under its own approval rules. State them in the plan. Where the branch takes no direct push, branching off before pushing is the user's step — the commits are the same.
- **Never stash, reset, force or bypass a hook** to keep a pass moving. A pass that cannot go on cleanly stops.
- **Attribution-free** — no agent self-naming, no `Generated with`/🤖 line, no session URL.

## Reference

- **Open it at preflight** for the recipes that read the branch, the tree and the distance to the remote, and for what each step needs in order to run: [REFERENCE.md](REFERENCE.md).
- **Open it before the first gate run** — the check-command contract says which command is the gate, what "none declared" means, and where it may run.
- **Open it at the report** for the outcome vocabulary and the report's shape.
