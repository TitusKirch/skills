---
name: maintain-repo
metadata:
  summary: Runs the maintenance skills as one ordered pass — dependencies, config, instruction files, README, docs — gated per step.
description: Runs one upkeep pass over a repo by calling the maintenance skills in a fixed order — merge-deps, update-deps, configure-tituskirch-skills, write-agent-instructions, write-contributing, compact-readme, write-docs — each under its own plan and confirmation, with the repo's gate and a commit between steps and one report at the end. It does none of their work itself, reconciles what exists and starts nothing new unless asked, and stops on a red gate. Never pushes. Opt-in per-step schedules add a status, a due-only run and a forced step, with a model-free check a scheduler can run. For one of those jobs alone, use that skill. Invoke manually only — never fires proactively. Use when the user asks for repo upkeep, maintenance or housekeeping as a whole, to bring a repo up to date, or says things like "maintain this repo", "do the upkeep", "run the maintenance pass", "Repo pflegen", "Wartungslauf", "bring das Repo auf Stand".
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

One upkeep pass over a repo: the maintenance skills, called in a fixed order, each doing its own job on its own terms. **This skill does none of their work.** What it adds is what no single one of them has — the order, a clean tree and a green gate between steps, a commit per step, and one report over all of them. **Manual invocation only**: a pass never starts because a lockfile looks stale or a README reads long. Step catalogue, preflight recipes and the gate contract: [REFERENCE.md](REFERENCE.md).

**Opted out?** If the repo config sets `maintainRepo` to `false`, this skill is **disabled** for the repo — stop immediately and tell the user it is turned off in `.tituskirch-skills.json`. An _absent_ `maintainRepo` block is **not** disabled. Check `.maintainRepo == false` on the resolved config before any action.

## The pass

| #   | Step               | Skill                         | Asked to                                                           |
| :-- | :----------------- | :---------------------------- | :----------------------------------------------------------------- |
| 1   | Bot requests       | `merge-deps`                  | triage and merge what the dependency bot opened                    |
| 2   | Dependencies       | `update-deps`                 | update in its default range, and report what it holds              |
| 3   | Skills config      | `configure-tituskirch-skills` | reconcile the config, check it for drift, offer undecided features |
| 4   | Agent instructions | `write-agent-instructions`    | fold other clients' files in, reconcile, cut a grown file          |
| 5   | Contributor guide  | `write-contributing`          | reconcile                                                          |
| 6   | README             | `compact-readme`              | compact, where the README has grown                                |
| 7   | Docs               | `write-docs`                  | reconcile                                                          |

**The order is the dependency order.** Dependencies come first because they can replace the tools and the skills every later step runs on; the config next, because the writers after it read it; the instruction file and the guide before the README and the docs, which link to them; the docs last, because they describe the result.

**Every call is optional.** A skill that is not installed makes its step **skipped — not installed**: the pass carries on and the report says so. It never imitates a missing skill. A pass with no step left to run stops before it starts.

**Upkeep reconciles what exists; it starts nothing.** A missing config, instruction file, guide, README or docs tree is not created — the report names it, with the skill that scaffolds it ([step catalogue](REFERENCE.md#step-catalogue)). A request may widen that ("and set up what is missing"); then that step's skill scaffolds, on its own plan.

**A request picks steps, and a limit it states goes with the step.** "Only the dependencies", "without the docs" picks steps. "Only the patch updates", "merge nothing" is a limit: it is passed on to the step's skill **as it was said**, and it holds against whatever the config would otherwise let that skill do — the narrower of the two wins. The pass invents no limit of its own and answers no confirmation. A limit a step's skill cannot take → ask, or skip the step and say so; never drop the limit and run the step.

## Scheduled upkeep

**Opt-in, and only when asked for.** A repo schedules steps in `maintainRepo.schedule` — per step an interval in days ([Schedule](REFERENCE.md#schedule)); a step named nowhere there is never due, and `schedule: false` is the recorded decline — no step is. **The ordinary pass is unchanged**: it neither reads the schedule nor writes the run log. The schedule applies only to three requests:

| Request                                                                     | Mode            | What runs                                                                                             |
| :-------------------------------------------------------------------------- | :-------------- | :---------------------------------------------------------------------------------------------------- |
| "what is due", "maintenance status", "was steht an"                         | **status**      | `schedule.sh status`, shown as it is. **No step runs**, nothing is written                            |
| "run what is due", "due only", "nur was fällig ist" — or a scheduler's call | **due only**    | the pass, with exactly the steps the check names as due; every other step **skipped — not asked for** |
| "run update-deps now", "force write-docs"                                   | **forced step** | the pass, with that one step, due or not                                                              |

**The check needs no model.** [`templates/schedule.sh`](templates/schedule.sh) `check` reads the local clock, the [run log](REFERENCE.md#the-run-log) and git history — never the forge, never a registry — and exits `0` due, `10` nothing to act on, anything else unknown. A loop or scheduler runs it and starts an agent **on `0` only**; that agent is then asked for **due only**. With no schedule configured it says so and asks for no run.

**The run log belongs to this clone**: in the git common dir, shared by its worktrees, scoped to the maintenance base, never committed. A due-only or forced run **records every step it attempted**, right after the step ends — `schedule.sh record <step> <outcome>` with the outcome mapped as [the run log](REFERENCE.md#the-run-log) says — and records nothing for a step it did not attempt. A completed or checked-and-unchanged run advances the step's baseline; a failed, declined or held one does not. A check that ends **unknown** — a corrupt log, no base, a schedule it cannot read — stops the mode before any step: it is reported, never treated as nothing due, and a corrupt log never as a missing one.

**Unattended** (`attended: false`), a scheduled run takes **only the part of a step its own skill can be limited to**: step 1 runs as "merge nothing", step 2 as "no majors", and **every merge and every major update is held** for a human — also where `mergeDeps.merge` would let `merge-deps` merge, because a standing approval permits a merge, it does not make scheduled upkeep perform one. A step whose skill cannot enforce the limit is **held as a whole**. Held work is recorded once (`--note`), shown in the status and the report, and delivered nowhere else; it does not wake a worker again ([Unattended](REFERENCE.md#unattended)).

## Steps as workers

**Opt-in per step, through the root `agents` key.** A step with an entry runs as its own worker, started through the root `launcher`; a step without one runs in this session, as above. The gate, the commit and the report stay with the pass either way ([Steps as workers](REFERENCE.md#steps-as-workers)).

- **`run`** names one worker. **`escalate`** names two, cheapest first, and is acted on for `merge-deps` and `update-deps` only — their risky decisions are rules: a major waits for a human, only a green head is merged. On any other step the plan and the report say it has **no effect**, and the step runs in this session — decided before any worker is checked, so a launcher that cannot start one never skips it.
- **The first worker assesses before it changes anything**: routine work — patch and minor bumps, nothing unusual — it does itself; work that looks hard — a breaking-change note, many affected packages, a known trouble spot — it hands on at once, without trying.
- **An objective failure hands on too**: a red gate, a failed command, a run ending blocked — for `merge-deps` also a request whose own head verifies red, held and handed on with its head and output; a failure before any request is identified hands on its command and output alone. A conflict does not — each skill handles it by its own rules — and neither does a major waiting for a human, or a declined plan.
- **The second worker takes over** in the same tree, with the first attempt's diff and what failed, and decides itself whether to build on it or start over. **One level**: when it fails too — a red request head included — the step goes to the human. The report names both attempts.
- **A worker that cannot be started is never replaced.** Preflight checks it; a step whose worker the launcher cannot start — or, attended, cannot let the human answer — is **skipped — worker unavailable**, never run in this session instead.

## Workflow

### 1. Preflight — read-only

- **Resolve the config** and the branch the pass runs on: `pr.base`, else **ask**, naming the remote's branches. Never the branch the session happens to be on ([REFERENCE.md](REFERENCE.md#preflight)).
- **An undecided feature gets one line, nothing more.** Where `maintainRepo.schedule` is **unset** in the resolved config, print once per run: _"`maintainRepo.schedule` is an opt-in feature this repo has not decided — `configure-tituskirch-skills` offers it."_ Then carry on with the default. Write nothing and ask nothing; a set key, `false` included, is a decision and stays quiet, and unattended the line goes into the run's report. The steps' own skills print their own lines.
- **The tree is clean — untracked files included, asked for by name.** Anything modified or untracked → **stop** and name the files. A repo that sets `status.showUntrackedFiles=no` shows none unless the read asks for them, and a file nobody saw ends up in a step's commit. Never stash them, never commit them along: the pass tells a step's changes from the tree's by starting clean.
- **The base is level with its remote — the base, not the branch the session is on.** Measured on the local base against the remote's ([recipe](REFERENCE.md#preflight)). Behind → pulling is the plan's first action. Ahead → step 1 is skipped, because a merge on the forge would diverge the branch. Diverged → stop. **Could not be measured** — no local base, no upstream, a fetch that failed — is **unknown**, said as that: step 1 does not run on a base nobody could place.
- **The gate is known, and it can run here** — the repo's own check command ([contract](REFERENCE.md#running-the-repos-checks)), and a runner to run it in. None declared is a finding the plan states, never a pass. **No runner can be made** → the plan says **gate unavailable**, with the missing capability, before anything is confirmed: no step that changes the tree could be committed.
- **Which steps can run, and as what** — installed, and with something to reconcile ([step catalogue](REFERENCE.md#step-catalogue)). For step 4 that includes **which job** it will be: an `AGENTS.md` is reconciled; a `CLAUDE.md` alone is **migrated**, which writes a new file and may remove or reduce the old one.
- **Who commits** — whether `atomic-commit` is installed. Without it the pass ends after its first changing step.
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

1. **Call the skill** with the request from the table, any limit of this request and every limit the pass imposes, **as its caller** — in this session, or by starting the step's worker, whose prompt carries those limits, for step 1 the pass's branch, and the step result it ends with ([starting and reading a worker](REFERENCE.md#starting-and-reading-a-worker)): under a pass, a step's skill writes and **does not commit** — not through `atomic-commit` and not by itself where that is missing. Its plan and its confirmation reach the human unchanged. A "no" there makes the step **declined**; a declined step that left nothing in the tree lets the pass move on.
2. **Tree changed → run the gate, in a runner** — after a worker too, whatever its result says — [`templates/verify-run.sh`](templates/verify-run.sh) with `--tree`, or one that yields the same record. A green the step's own skill reports counts only for **this** tree: the same source identity the record names, the same gate command, a runner, exit 0. Anything else — another tree, a file changed after its run — and the gate runs again.
3. **Green → commit the step**, once, through `atomic-commit` under the pass's confirmation. **Optional call** — absent, the pass ends here with the tree as it is, because the next step could not tell its changes from these.
4. **The tree is clean again, and holds exactly that commit.** A commit that was declined, failed or took only part of the changes, a file left over, or a commit the pass did not make — the step's skill committed after all — **stops the pass** before the next step.
5. **Record** the outcome, the commits, what the skill held or could not establish, and its gap report — and, in a due-only or forced run, in the run log too ([which outcome](REFERENCE.md#the-run-log)). The ordinary pass writes no log.

**Step 1 is the one step that changes the forge, not the tree.** Under the pass `merge-deps` takes only the requests whose base is the pass's branch; a request into another branch **stays where it is** and is named in the report — a run of `merge-deps` on its own is what takes it. After a merge: pull, then run the gate on the base — each request was verified on its own head, not all of them together.

### 4. Stop — and leave it readable

| Happens                                                                        | Then                                                                                                                                       |
| :----------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------- |
| **The gate is red** after a step that changed the tree                         | Stop. The step's changes stay in the tree, uncommitted. Never commit over red, never revert to get green                                   |
| **The gate is red after step 1 merged**                                        | Stop. Nothing is "uncommitted": the merges are **on the forge**, and the base there is red. Say which requests landed, and on which branch |
| **The gate is unavailable** — no runner, a missing input, another toolchain    | Stop: **gate unavailable**, with the reason. The changes stay in the tree, uncommitted; the gate is not run on the host instead            |
| A commit was declined, failed, took part of the changes, or was not the pass's | Stop. Say what is committed and what is still in the tree                                                                                  |
| A step leaves something it cannot finish — a conflict, a half-run update       | Stop. Say what state the tree is in                                                                                                        |
| A step's plan is declined, and nothing was changed                             | Not a stop — the next step runs                                                                                                            |
| A skill reports itself switched off for this repo                              | **skipped — switched off**; the next step runs                                                                                             |

**Under `escalate`, the first worker's failure is not yet a stop**: a red gate, a failed command or a blocked run hands the step on to the second worker ([escalation](REFERENCE.md#escalation)), and the table applies once that one fails. **The second worker ending `failed` or `blocked` is a stop** even where the tree is clean and the gate green — for step 1 a request whose own head verified red again; the report names the request, its head SHA and the failed check. A missing or malformed worker result is a stop at once, with the tree as it stands.

A stopped pass runs no later step: each one would build on a tree nobody has checked.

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
- **The schedule is opt-in and narrows only.** Only scheduled steps take part in status and due-only; the ordinary pass ignores the schedule and the log. Unattended, merges and majors are held, whatever a config key would otherwise permit.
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
