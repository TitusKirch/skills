---
name: maintain-repo
metadata:
  summary: Reports GitHub alerts and runs upkeep in order, checking each change before committing.
description: Runs the maintenance skills in order, from GitHub alert reporting, dependencies and config through manifest links and docs. The request approves their routine work, and the report lists everything held for you once. Works on a new branch in its own worktree and leaves your checkout alone. Requires a green gate and commit between changing steps. Reconciles existing files, reports once and never pushes. Opt-in schedules support status, due-only and forced steps. Use on an explicit request for repository upkeep, maintenance or housekeeping, such as "maintain this repo", "run the upkeep" or "Repo pflegen".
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

Run selected steps under the narrower of the request and config. Hold a step that cannot honor it.

For requested product checks or upgrades, use [installed product skills](REFERENCE.md#product-skills) within the authorized work. A standalone product request runs only that operation. Discovery creates no work or schedule entries.

## Scheduled upkeep

The ordinary pass ignores the schedule and log. For scheduled requests require `--check maintenance` and use [the scheduler](REFERENCE.md#schedule).

| Request                                             | Action                                                             |
| :-------------------------------------------------- | :----------------------------------------------------------------- |
| "what is due", "maintenance status", "was steht an" | Run `sh "$skill/templates/schedule.sh" status` and show its output |
| "run what is due", "due only", "nur was fällig ist" | Run exactly the due steps                                          |
| "run update-deps now", "force write-docs"           | Run that step regardless of due status                             |

The model-free `check` uses the clock, log and local Git history. Start a due-only run on exit `0` and [repeat the check](REFERENCE.md#the-steps-and-what-makes-them-due) on the base preflight chose. Exit `10` means nothing due. Report any other exit as unknown and stop before a step. Only a schedule committed at `HEAD` can make a step due.

For due-only and forced runs, [record](REFERENCE.md#the-run-log) each attempted step immediately. A due skill that is off or missing is `held`, even if none can run. Skip recording for plan-only runs. The log lives in the Git common dir, shared by worktrees and scoped to the base.

Apply the [unattended limits](REFERENCE.md#unattended) even where config permits more. Pass an explicit forge target only to calls for its selected repository role. Hold a step entirely if it cannot apply its limit. Record held work once with `--note` and surface it in status and the report.

## Steps as workers

Run here or delegate only through [T3 Code](REFERENCE.md#steps-as-workers).

## Workflow

### 1. Preflight — read-only

- **Check dependencies and resolve config** using [the preflight reader](REFERENCE.md#reading-the-config).
- If `maintainRepo.schedule` is unset, say once _"`maintainRepo.schedule` is an opt-in feature this repo has not decided — `tituskirch-skills-setup` offers it."_ Continue on defaults without asking or writing. Include the notice in unattended reports.
- **Fetch and choose the base** with the [preflight recipe](REFERENCE.md#preflight) — the one the request names, then `pr.base`, then `dev`, then the remote's default branch. Stop if a named or configured base is missing on the remote, or if the base commit's config sets another `pr.base`. If the connection is lost at any point before the worktree exists, use the last fetched copy of that base, say so and skip bot requests. Without a copy, stop.
- **Leave the user's checkout alone.** Its branch, files and local base neither stop the pass nor enter it. Name local changes and unpushed base commits as left out, and list earlier maintenance branches. Continue one only on explicit request.
- **Find the gate command and a runner** using the [gate contract](REFERENCE.md#running-the-repos-checks). State in the plan if no gate is declared or if the gate is unavailable, with the missing capability.
- **Which steps can run, and as what** — installed, and with something to reconcile ([step catalogue](REFERENCE.md#step-catalogue)). Hold the instructions step where it must create `AGENTS.md` from another client’s file, unless the request names that migration.
- **Optional** `atomic-commit` owns commits. If unavailable, end after the first changing step.
- **Who runs each step** — make the first [worker check](REFERENCE.md#before-a-worker-starts). Claim, reserve and start nothing yet.

### 2. Plan the pass

Show the base with its source and commit, the new branch and its worktree path, what is left out, the gate and its availability, and each step's runner or skip reason. Include any requested product operation, its target and its limits.

- **What happens without another yes.** Show each step's authority and requested limits. Dependency merges require the ceiling committed on each pushed target. Show the confirmation policy and report-only targets.
- **What the request approves.** Fetching, creating the worktree, the [routine work](REFERENCE.md#routine-and-held-work) of the selected steps and **one commit after each green gate**. Everything else is held unless the request names it. The approval ends with the pass and is never stored.
- **Where the commits go.** The maintenance branch, unpushed. Pushing it or opening a pull request takes an explicit request.
- **Where the pass can first stop** — the first step that changes the tree with no skill to commit it, or with no gate to check it.

Show the plan and start. Ask first only for a base that cannot be resolved, a worker with extra cost, or where the request asks to confirm the pass. If it asks to confirm **each step**, approve no step in advance: every skill, here or in a worker, shows its own plan and waits for a yes to it, before merges and each requested major too. Unattended, hold instead. Hold whatever would widen the scope or change the target. Report a newer base commit or a small plan change and go on.

**Plan-only triggers** — "just show me", "dry run", "plan only", "nur den Plan", "nichts ausführen": print the pass plan, create nothing, run no step.

### 3. Run the steps, one at a time

[Create the worktree](REFERENCE.md#the-maintenance-worktree) and do everything below in it. Repeat the [worker check](REFERENCE.md#before-a-worker-starts) on its path before the first claim, reservation or start. Recheck its HEAD settings and the scheduled scope before step 1 and after a fast-forward or commit. Replan on drift. Require `--check write` before writes and `--check verify` before gates. Keep [reservations](REFERENCE.md#steps-as-workers) for workers and checks.

Pass `merge-deps` this run’s Dependabot result, including unknown. For bot requests, see `sh "$skill/templates/work-loop.sh" task help`. Announce limits and carry the task ID across retries and workers. Exhaustion stops only the admissions or submissions it governs. Continue authorized assessments at the merge ceiling and run other authorized steps, including `update-deps`.

For each step that runs:

1. **Pass the scoped request and all limits** to each step or delegated product operation, here or via its [worker](REFERENCE.md#starting-and-reading-a-worker). Pass the base for bot requests and the worktree to every step. A step that needs a tree lock takes one there. Return local edits to the caller for its gate and commit. Hand over [`approved: routine`](REFERENCE.md#routine-and-held-work), show the skill's plan, collect what it holds and go on without asking. Forward a question from an older skill that does not know the handover, or [from a worker](REFERENCE.md#a-worker-that-asks). Unattended, hold that step.
2. **Gate every changed tree**, even after a worker. Use [`templates/verify-run.sh --tree`](templates/verify-run.sh) or an equivalent runner record. Reuse a green result only if it records this exact tree's source identity, the same gate command, a runner and exit 0. Otherwise rerun.
3. **Green → commit the step** once through **Optional** `atomic-commit`, under the pass's approval. If unavailable, end here with the edits uncommitted.
4. **Continue only with a clean tree and exactly the pass's commit.** A declined, failed, partial or unexpected commit, or any leftover file, stops the pass.
5. **Record** the result, commits and holds for the report. For due-only or forced runs, [log the step outcome](REFERENCE.md#the-run-log). Keep product tooling gaps in the report only.

After `update-deps`, run [requested majors](REFERENCE.md#requested-majors) one at a time, then record the step.

Only `merge-deps` changes the forge. It handles requests targeting the pass’s base. Report requests for other branches and leave them for standalone `merge-deps`. After a merge [fast-forward](REFERENCE.md#the-maintenance-worktree) the worktree and gate the combined tree. Stop if that is refused. Take no other base update.

### 4. Stop — and leave it readable

- A red or unavailable gate after edits leaves the diff uncommitted. Report the reason and paths. Keep the runner boundary; leave the work in the worktree. The one exception is a [requested major](REFERENCE.md#requested-majors), tried in a worktree of its own. It is held and the pass continues.
- A red gate after a merge leaves it on the forge. Name the requests and the base that is red.
- A partial, declined, failed or unexpected commit stops the pass. Name what landed and what is in the tree. An unfinished step also stops.
- A declined plan that left a clean tree, or a step switched off in config, lets the pass continue.

For planned dependency escalation, hand failures to a second worker only on [authorized retry](REFERENCE.md#escalation). Its failure stops even with a clean tree, including a bot request whose own head verified red again. Name the request, head and failed check. A missing or malformed worker result stops immediately, unless [the worker asked](REFERENCE.md#a-worker-that-asks).

A stopped pass runs no later step.

### 5. Report

[Report once](REFERENCE.md#the-report). Include safe alert totals and gaps, each step’s outcome and commits, every held item once under **Needs you**, reasons for skips, other bot targets, missing files and scaffold skills. Give the worktree path, the branch and its commits, and say that nothing was pushed. Keep a worktree with commits or edits. [Remove](REFERENCE.md#the-maintenance-worktree) only one this pass created that ended clean without a commit.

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
- **The approval covers routine work and what the request names.** Hand it on unchanged, never widen it and never answer a question a skill still asks. A limit in the request only narrows it.
- **The pass commits; a step's skill under it does not.** One commit per step or requested major, after a green gate.
- **No gate, no commit.** Red stops the pass; unavailable stops it too, and is never answered by running the checks on the host.
- **Never push, never open a pull request.** A merge happens only inside `merge-deps`, under its own approval rules. State them in the plan.
- **Never switch, pull or write in the user's checkout**, and never reuse, reset or overwrite an earlier maintenance branch or worktree.
- **Never stash, reset, force or bypass a hook** to keep a pass moving. A pass that cannot go on cleanly stops.
- **Attribution-free** — no agent self-naming, no `Generated with`/🤖 line, no session URL.

## Reference

- **Open it at preflight** for the recipes that choose the base and create the worktree, and for what each step needs in order to run: [REFERENCE.md](REFERENCE.md).
- **Open it before the first gate run** — the check-command contract says which command is the gate, what "none declared" means, and where it may run.
- **Open it at the report** for the outcome vocabulary and the report's shape.
