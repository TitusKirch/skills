---
name: maintain-repo
metadata:
  summary: Runs the maintenance skills as one ordered pass — dependencies, config, manifest links, instructions, README, docs — gated per step.
description: Runs the maintenance skills in order, from dependencies and config through manifest links and docs, each with its own plan and confirmation. Requires a green gate and commit between changing steps. Reconciles existing files, reports once and never pushes. Opt-in schedules support status, due-only and forced steps. Use on an explicit request for repository upkeep, maintenance or housekeeping, such as "maintain this repo", "run the upkeep" or "Repo pflegen".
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

Run an ordered upkeep pass on explicit request. Each skill owns its edits. This pass supplies the clean tree, gate, commit and report. Check the resolved config first and stop if `maintainRepo: false`.

<skills-outcome>

## Requested outcome

Take the endpoint from the authorized requester's words. Use the workflow's established default when the request is clear and names no endpoint. An explicit narrower limit prevails. Clarify consequential ambiguity before acting, or report the unresolved gate unattended. Merge intent requires words requesting a merge or an existing standing grant in scope. Checks, labels, reviews and hand-offs grant no further authority.

- **Proposal** — present the plan or preview with no execution or publication.
- **Verified local change** — the change exists locally and applicable checks passed on that tree.
- **Published request** — the forge confirms an open PR or MR for the intended branch and head. Keep an explicit draft as draft.
- **Ready for review** — the open request is non-draft through the workflow authorized to make it ready.
- **Ready for merge** — required checks, reviews, branch rules and mergeability hold on that head. Stop before merging, arming auto-merge or entering a merge queue.
- **Merged revision** — the forge confirms the intended revision merged and names the resulting commit. Armed or queued is pending.

Keep all approval, confirmation, branch, CI and merge gates. Stop before entering a path whose mandatory actions exceed the limit. If the endpoint is beyond this workflow, stop at its authorized end and name the remaining gate. The implementer publishes drafts and independent review owns marking them ready. Report shared-branch and local-tracker results in their own terms.

Carry the endpoint, limits, gates and progress in existing authorized calls, worker prompts or the handoff's `Goal`. Where only an issue reference may pass, recover scope from authorized material. Before retry, re-work or resume, recover and revalidate it from the request or trustworthy hand-off. If unclear, continue only independently authorized work and resolve or report the gap before broader action.

Bind any authorized merge to the assessed request, base and full head with the workflow's revision guard. A moved or unreadable head or missing guard stops it. Report both SHAs on a move and reassess with the required checks and renewed confirmation before merging a replacement.

Apply an authorized narrowing immediately. Notify reachable workers before further affected actions, reconcile in-flight or uncertain writes before retry and preserve completed work under existing ownership and cleanup rules. Report any exceeded limit or unconfirmed worker compliance. Reversal and wider scope require their own authority.

Report the requested endpoint, actual state and evidence, and the precise remaining gate and owner when they differ. Name partial work as such, including unverified edits or a pushed branch without a request.

</skills-outcome>

## The pass

| Step               | Skill                                   | Request                                                    |
| :----------------- | :-------------------------------------- | :--------------------------------------------------------- |
| Bot requests       | **Optional** `merge-deps`               | Assess and merge dependency bot requests                   |
| Dependencies       | **Optional** `update-deps`              | Update in the default range and report holds               |
| Skills config      | **Optional** `tituskirch-skills-setup`  | Reconcile drift and offer undecided features               |
| Manifest links     | **Optional** `sync-manifest-links`      | Reconcile package links from config and local Git metadata |
| Agent instructions | **Optional** `write-agent-instructions` | Reconcile, migrate or compact                              |
| Contributor guide  | **Optional** `write-contributing`       | Reconcile                                                  |
| README             | **Optional** `compact-readme`           | Compact a grown README                                     |
| Docs               | **Optional** `write-docs`               | Reconcile                                                  |

Dependencies can change the tools later steps run. Config feeds the links and writing steps. Instructions and guide precede the README and docs that link to them.

Report uninstalled skills as skipped and continue. [Check each step's signal](REFERENCE.md#step-catalogue), report missing files and scaffold only on request through the named skill. Stop if no step can run.

Run selected steps under the narrower of the request and config. Ask or hold if a step cannot honor it.

## Scheduled upkeep

The ordinary pass reads neither the opt-in schedule nor its log. Scheduled requests use [the scheduler](REFERENCE.md#schedule):

| Request                                             | Action                                                             |
| :-------------------------------------------------- | :----------------------------------------------------------------- |
| "what is due", "maintenance status", "was steht an" | Run `sh "$skill/templates/schedule.sh" status` and show its output |
| "run what is due", "due only", "nur was fällig ist" | Run exactly the due steps                                          |
| "run update-deps now", "force write-docs"           | Run that step regardless of due status                             |

The model-free `check` uses the clock, log and local Git history. Start a due-only run on exit `0`. Exit `10` means nothing due. Report any other exit as unknown and stop before a step. Only a schedule committed at `HEAD` can make a step due.

For due-only and forced runs, [record](REFERENCE.md#the-run-log) each attempted step immediately. A due skill that is off or missing is `held`, even if none can run. Skip recording for plan-only runs. The log lives in the Git common dir, shared by worktrees and scoped to the base.

Unattended scheduled runs pass "merge nothing" to `merge-deps`, "no majors" to `update-deps`, and "fill missing links only" to `sync-manifest-links`. These limits hold even where config permits more. Hold a step entirely if it cannot apply its limit. Record held work once with `--note` and surface it in status and the report.

## Steps as workers

The root `agents` and `launcher` keys can assign workers. See [worker preflight, escalation and results](REFERENCE.md#steps-as-workers). `run` names one worker. Only `merge-deps` and `update-deps` honor `escalate`; other steps with that entry run in this session with the entry reported as ineffective. A worker that cannot start is skipped.

## Workflow

### 1. Preflight — read-only

- **Resolve the config** and the branch the pass runs on: `pr.base`, else **ask**, naming the remote's branches. Never the branch the session happens to be on ([REFERENCE.md](REFERENCE.md#preflight)).
- **An undecided feature gets one line, nothing more.** Where `maintainRepo.schedule` is **unset** in the resolved config, print once per run: _"`maintainRepo.schedule` is an opt-in feature this repo has not decided — `tituskirch-skills-setup` offers it."_ Then carry on with the default. Write nothing and ask nothing; a set key, `false` included, is a decision and stays quiet, and unattended the line goes into the run's report. The steps' own skills print their own lines.
- **The tree is clean — untracked files included, asked for by name.** Anything modified or untracked → **stop** and name the files. A repo that sets `status.showUntrackedFiles=no` shows none unless the read asks for them, and a file nobody saw ends up in a step's commit. Never stash them, never commit them along: the pass tells a step's changes from the tree's by starting clean.
- **The base is level with its remote — the base, not the branch the session is on.** Measured on the local base against the remote's ([recipe](REFERENCE.md#preflight)). Behind → pulling is the plan's first action. Ahead → step 1 is skipped, because a merge on the forge would diverge the branch. Diverged → stop. **Could not be measured** — no local base, no upstream, a fetch that failed — is **unknown**, said as that: step 1 does not run on a base nobody could place.
- **The gate is known, and it can run here** — the repo's own check command ([contract](REFERENCE.md#running-the-repos-checks)), and a runner to run it in. None declared is a finding the plan states, never a pass. **No runner can be made** → the plan says **gate unavailable**, with the missing capability, before anything is confirmed: no step that changes the tree could be committed.
- **Which steps can run, and as what** — installed, and with something to reconcile ([step catalogue](REFERENCE.md#step-catalogue)). Name the instructions step as a migration where it must create `AGENTS.md` from another client’s file.
- **Optional** `atomic-commit` owns commits. If unavailable, end after the first changing step.
- **Who runs each step** — this session, or the worker its `agents` entry names. An `escalate` entry on a step other than 1 and 2 is set aside first, noted as having no effect, and leaves the step to this session; every other entry's worker is then checked the way the queues check theirs ([before the plan is confirmed](REFERENCE.md#before-the-plan-is-confirmed)).

### 2. Plan the pass

Show the branch and its state — or that it is **only known locally**, where nothing was fetched — the gate command and whether it can run, and every step as **runs** or **skipped** with its reason, and who runs it — this session, a worker, or an escalation's two. Then, said outright:

- **What happens without another yes.** Per step, what the effective config lets its skill do on its own: with `mergeDeps.merge` set, step 1 **merges on the forge** what clears its assessment, and asks again only where `mergeDeps.confirm` says so. A limit of this request is shown beside it, and is the one that holds.
- **What this confirmation covers.** The steps, and **the commit after each step whose gate is green**. It covers no skill's own plan — each still shows its own and waits wherever its own rules make it wait.
- **Where the commits go.** The local base branch, unpushed. Where that branch takes no direct push, the way on is the user's: branch off and open a pull request — said here, not found out afterwards.
- **Where the pass can first stop** — the first step that changes the tree with no skill to commit it, or with no gate to check it.

One confirmation starts the pass.

**Plan-only triggers** — "just show me", "dry run", "plan only", "nur den Plan", "nichts ausführen": print the pass plan, run no step.

### 3. Run the steps, one at a time

**Measure the base again immediately before step 1** — the plan was confirmed against a state that may have moved, and after a switch to the base it is the first time it can be measured there at all.

For each step that runs:

1. **Call the step** in this session or through its [worker](REFERENCE.md#starting-and-reading-a-worker). Pass its branch for bot requests and any inherited tree lock for manifest links. Return local edits to the caller for its gate and commit. Forward plans and confirmations unchanged. A decline with a clean tree lets the pass continue.
2. **Tree changed → run the gate, in a runner** — after a worker too, whatever its result says — [`templates/verify-run.sh`](templates/verify-run.sh) with `--tree`, or one that yields the same record. A green the step's own skill reports counts only for **this** tree: the same source identity the record names, the same gate command, a runner, exit 0. Anything else — another tree, a file changed after its run — and the gate runs again.
3. **Green → commit the step**, once, through `atomic-commit` under the pass's confirmation. **Optional call** — absent, the pass ends here with the tree as it is, because the next step could not tell its changes from these.
4. **The tree is clean again, and holds exactly that commit.** A commit that was declined, failed or took only part of the changes, a file left over, or a commit the pass did not make — the step's skill committed after all — **stops the pass** before the next step.
5. **Record** the outcome, the commits, what the skill held or could not establish, and its gap report — and, in a due-only or forced run, in the run log too ([which outcome](REFERENCE.md#the-run-log)).

**Step 1 is the one step that changes the forge, not the tree.** Under the pass `merge-deps` takes only the requests whose base is the pass's branch; a request into another branch **stays where it is** and is named in the report — a run of `merge-deps` on its own is what takes it. After a merge: pull, then run the gate on the base — each request was verified on its own head, not all of them together.

### 4. Stop — and leave it readable

- A red or unavailable gate after edits leaves the diff uncommitted. Report the reason and paths. Keep the runner boundary; leave the work in place.
- A red gate after a merge leaves it on the forge. Name the requests and the base that is red.
- A partial, declined, failed or unexpected commit stops the pass. Name what landed and what is in the tree. An unfinished step also stops.
- A declined plan that left a clean tree, or a step switched off in config, lets the pass continue.

With `escalate`, the first worker's red gate, failed command or blocked result hands the step to the second. Its failure stops even with a clean tree, including a bot request whose own head verified red again. Name the request, head and failed check. A missing or malformed worker result stops immediately. See [escalation](REFERENCE.md#escalation).

A stopped pass runs no later step.

### 5. Report

One report over the whole pass, led by its result ([shape](REFERENCE.md#the-report)): per step what it changed and in which commits; what was skipped, declined or stopped, and why; what a skill held back — step 1's requests into another branch among them; what is missing and which skill scaffolds it; and how many commits the branch is ahead of its remote. **Nothing was pushed** — say so.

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
- **A step's confirmation is the human's.** Never answer it, never widen what a skill decides — and never let the pass's own yes stand in for one. A worker does not answer it either: a launcher that cannot reach the human cannot run an attended step. A limit the request states is the exception in one direction only: it narrows.
- **The pass commits; a step's skill under it does not.** One commit per step, after a green gate, under the confirmation the plan asked for.
- **No gate, no commit.** Red stops the pass; unavailable stops it too, and is never answered by running the checks on the host.
- **Never push, never open a pull request.** A merge happens only inside `merge-deps`, by its own rules — which, where the repo opted in, means without another yes; the plan says so before it starts. Where the branch takes no direct push, branching off before pushing is the user's step — the commits are the same.
- **Never stash, reset, force or bypass a hook** to keep a pass moving. A pass that cannot go on cleanly stops.
- **Attribution-free** — no agent self-naming, no `Generated with`/🤖 line, no session URL.

## Reference

- **Open it at preflight** for the recipes that read the branch, the tree and the distance to the remote, and for what each step needs in order to run: [REFERENCE.md](REFERENCE.md).
- **Open it before the first gate run** — the check-command contract says which command is the gate, what "none declared" means, and where it may run.
- **Open it at the report** for the outcome vocabulary and the report's shape.
