---
name: maintain-repo
metadata:
  summary: Reports GitHub alerts and runs upkeep in order, checking each change before committing.
description: Runs repository upkeep on request ("maintain this repo", "run the upkeep", "Repo pflegen"). Reports GitHub alerts, reconciles dependencies, config, manifest links and docs. Overlaps independent checks and isolated trials, gates and commits routine changes in order on a separate local branch and reports holds once. Never pushes. Supports opt-in maintenance status, due-only and forced steps.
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

Run an ordered upkeep pass on explicit request. Each skill owns its edits. The pass owns its worktree, gate, commits and report. Resolve committed HEAD first. Stop if `maintainRepo: false`.

For manual and scheduled work, apply the selected worker’s GitHub rule before your own reads too — `triage-security` for alerts, **The forge and its host** in `merge-deps` for requests, `update-deps` for Actions, `atomic-commit` for badges, `sync-manifest-links` for manifest URLs and `write-contributing` for all lookups including branch, private reporting and required PR checks. Use only `gh`, including shipped readers. Carry verified destination and account across workers. Report conflicts or failure and hold that operation. Never switch tools or accounts.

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

## The pass

Integrate selected steps in this order. Apply the narrower of request and config. Hold steps unable to comply.

1. **Optional** `triage-security` — report GitHub alerts and coverage here.
2. **Optional** `merge-deps` — assess and merge bot requests. Use standalone advisory fallback without triage.
3. **Optional** `update-deps` — default range.
4. **Optional** `update-tituskirch-skills` — automatic config changes only.
5. **Optional** `sync-manifest-links` — package links from config and Git.
6. **Optional** `write-agent-instructions` — reconcile, migrate or compact.
7. **Optional** `write-contributing` — reconcile.
8. **Optional** `compact-readme` — compact a grown README.
9. **Optional** `write-docs` — reconcile.

Skip missing skills. [Check signals](REFERENCE.md#step-catalogue), report missing files and scaffold only on request. Stop if none can run. Limit [product calls](REFERENCE.md#product-skills) to requested operations, alone for standalone requests.

## Scheduled upkeep

The ordinary pass ignores the schedule and log. For scheduled requests require `--check maintenance` and use [the scheduler](REFERENCE.md#schedule).

- Status ("what is due", "was steht an") — show `sh "$skill/templates/schedule.sh" status`.
- Due only ("nur was fällig ist") — require `check` exit 0 and [repeat on the chosen base](REFERENCE.md#the-steps-and-what-makes-them-due). Run exactly what's due from committed HEAD. Exit 10 means none. Otherwise report unknown and stop.
- Force ("run update-deps now") — run that step regardless of due status.

For due and forced work [log](REFERENCE.md#the-run-log) each final step outcome immediately, never for previews. Missing or disabled due skills count as held even if none can run. Include holds once with `--note` in status and report. Enforce [unattended limits](REFERENCE.md#unattended) and pass explicit forge targets only for matching roles.

## Steps as workers

Run here or delegate only through [T3 Code](REFERENCE.md#steps-as-workers).

## Workflow

### 1. Preflight — read-only

- **Check dependencies and resolve config** using [the preflight reader](REFERENCE.md#reading-the-config).
- If `maintainRepo.schedule` is unset, say once _"`maintainRepo.schedule` is an opt-in feature this repo has not decided — `update-tituskirch-skills` offers it."_ Continue on defaults without asking or writing. Include the notice in unattended reports.
- **Fetch and choose the base** with the [preflight recipe](REFERENCE.md#preflight) — the one the request names, then `pr.base`, then `dev`, then the remote's default branch. Stop if a named or configured base is missing on the remote, or if the base commit's config sets another `pr.base`. If the connection is lost at any point before the worktree exists, use the last fetched copy of that base, say so and skip bot requests. Without a copy, stop.
- **Leave the user's checkout alone.** Its branch, files and local base neither stop the pass nor enter it. Name local changes and unpushed base commits as left out, and list earlier maintenance branches. Continue one only on explicit request.
- **Find the gate command and a runner** using the [gate contract](REFERENCE.md#running-the-repos-checks). State in the plan if no gate is declared or if the gate is unavailable, with the missing capability.
- **Which steps can run, and as what** — installed, and with something to reconcile ([step catalogue](REFERENCE.md#step-catalogue)). Hold the instructions step where it must create `AGENTS.md` from another client’s file, unless the request names that migration.
- **Optional** `atomic-commit` owns commits. If unavailable, end after the first changing step.
- **Who runs each step** — make the first [worker check](REFERENCE.md#before-a-worker-starts). Claim, reserve and start nothing yet.

### 2. Plan the pass

Show base, source and SHA, new branch, worktree, exclusions, gate and gaps, first possible stop, each runner or skip reason, product targets, [inputs, writes and prerequisites](REFERENCE.md#ordered-integration). State limits, committed merge ceiling per pushed target, confirmations and report-only targets. Approval covers fetch, worktree, selected [routine work](REFERENCE.md#routine-and-held-work) and one local commit per green change for this pass only. Hold anything else unless requested.

**Plan only** ("just show me", "dry run", "nur den Plan", "nichts ausführen") ends here without creating or starting anything. Otherwise start after showing the plan. Ask first for unresolved base, extra cost or requested confirmation. For **confirm each step**, each skill shows its plan and waits for individual consent before starting, including merges and majors. Hold unattended. Report minor changes or newer base and continue within scope.

### 3. Integrate in order

[Create the worktree](REFERENCE.md#the-maintenance-worktree). Repeat [preflight](REFERENCE.md#before-a-worker-starts) there before any claim, reservation or start. Require `--check write` for writes and `--check verify` for gates. Recheck HEAD settings and scheduled scope before work and after each commit or fast-forward.

Follow [ordered integration](REFERENCE.md#ordered-integration) and [reserve workers and checks](REFERENCE.md#before-a-worker-starts) on one task across retries. Announce limits. Exhaustion affects only governed starts or submissions. At the merge ceiling continue assessments and other steps including `update-deps`.

Only `merge-deps` changes the forge. Pass this run's Dependabot result including unknown. Serialize each authorized merge into the pass base with its [fast-forward](REFERENCE.md#the-maintenance-worktree) and combined gate. Stop on failure. Take no other base update. Leave other targets for standalone use.

1. Give each [worker](REFERENCE.md#starting-and-reading-a-worker) or local skill its scope, limits, assigned tree and `approved: routine` or confirmation policy. Take required locks there. Show plans, collect holds without prompting and forward [questions](REFERENCE.md#a-worker-that-asks) including older skills' questions. Hold unattended.
2. At its turn inspect the result. Transfer only verified scoped trial edits onto their clean parent. Use the separate major procedure for majors. **Gate every change** via [verify-run.sh](templates/verify-run.sh) `--tree` or equivalent. Reuse only recorded exit 0 for identical source identity, gate command and runner.
3. Commit once via **Optional** `atomic-commit`. If unavailable stop with the diff. Require exactly that commit and a clean tree. After routine dependency updates integrate [requested majors](REFERENCE.md#requested-majors) before recording the step.
4. Record results, commits and holds. Keep product tooling gaps out of the log.

### 4. Stop — and leave it readable

- Hold failed isolated trials and their dependents. Retain the attempts and continue unrelated safe work. Clean declines and disabled steps also allow continuation.
- Stop on red or unavailable pass gate, unfinished step, lost ownership, uncertain shared effect, declined, partial, failed or unexpected commit or leftover file. Leave edits uncommitted and merges in place. Never bypass isolation.
- Preserve [dependency escalation](REFERENCE.md#escalation) only on authorized retry. Second failure stops even on a clean tree. Report request, head and failed check. Missing or malformed results stop unless [the worker asked](REFERENCE.md#a-worker-that-asks).

On stop freeze starts and integration. Reconcile outstanding work without taking late results. Preserve files and attempts. Reversal needs authority.

### 5. Report

[Report once](REFERENCE.md#the-report). Give safe alert totals and gaps, outcomes, skips, missing files and scaffold skills, landed and other bot targets, red bases, pending starts, unrun steps, modified paths and owners. List holds once under **Needs you** with reasons, blocked dependents and attempt paths. Name worktree, branch and unpushed commits. [Remove](REFERENCE.md#the-maintenance-worktree) only this pass's clean worktree without commits.

<skills-plan>

## Presenting the plan

Whatever this skill puts in front of a human to decide on (a plan, a preview, a candidate list, a
findings report) is read **once, in a terminal**, so **every part of it renders on arrival**.

- **Never fold it behind a control.** A terminal cannot open `<details>`/`<summary>`, a tab or a
  "show more". Only the summary line prints.
- **Shorten instead of hiding.** Show every item that needs a decision, each with a visible id and
  its effect. Group the rest by something familiar (kind, verdict, ecosystem) with a count and a
  reason, and name the command that shows them in full.
- **This binds the message, not the files it writes.** `<details>` is fine in a README, an issue,
  a pull request or a docs page.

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

## Guardrails

- **Manual only.** Start a pass on an explicit request, never because the repo looks due. A scheduler asking for **due only** after the check exited `0` is such a request — the schedule it reads is one a human committed.
- **The schedule is opt-in and narrows only**: unattended, merges, majors and manifest URL replacements are held.
- **None of the steps' work is done here.** A missing skill is a skipped step, never a hand-rolled one; a worker that cannot be started is a skipped step, never this session in its place.
- **The approval covers routine work and what the request names.** Hand it on unchanged, never widen it and never answer a question a skill still asks. A limit in the request only narrows it.
- **The pass commits; a step's skill under it does not.** One commit per step or requested major, after a green gate.
- **No gate, no commit.** Red or unavailable pass gates stop integration. Never run checks on the host.
- **Never push, never open a pull request.** A merge happens only inside `merge-deps`, under its own approval rules. State them in the plan.
- **Never switch, pull or write in the user's checkout.** Continue earlier work only by explicit request after reconciliation. Never reset or overwrite it.
- **Never stash, reset, force or bypass a hook** to keep a pass moving. A pass that cannot go on cleanly stops.
- **Attribution-free** — no agent self-naming, no `Generated with`/🤖 line, no session URL.

## Reference

- **Open [REFERENCE.md](REFERENCE.md) at preflight** for the recipes and what each step needs, **before the first gate run** for the command that is the gate and where it may run, and **at the report** for the outcome words and the shape.
