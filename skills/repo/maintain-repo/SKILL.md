---
name: maintain-repo
metadata:
  summary: Runs the maintenance skills as one ordered pass — dependencies, config, instruction files, README, docs — gated per step.
description: Runs one upkeep pass over a repo by calling the maintenance skills in a fixed order — merge-deps, update-deps, tituskirch-skills-config, write-agent-instructions, write-contributing, compact-readme, write-docs — each under its own plan and confirmation, with the repo's gate and a commit between steps and one report at the end. It does none of their work itself, reconciles what exists and starts nothing new unless asked, and stops on a red gate. Never pushes. For one of those jobs alone, use that skill. Invoke manually only — never fires proactively. Use when the user asks for repo upkeep, maintenance or housekeeping as a whole, to bring a repo up to date, or says things like "maintain this repo", "do the upkeep", "run the maintenance pass", "Repo pflegen", "Wartungslauf", "bring das Repo auf Stand".
allowed-tools:
  - Read
  - Glob
  - Grep
  - Bash(jq:*)
  - Bash(git --no-optional-locks status:*)
  - Bash(git rev-parse:*)
  - Bash(git rev-list --left-right --count @{upstream}...HEAD)
  - Bash(git log --oneline @{upstream}..HEAD)
---

# maintain-repo

One upkeep pass over a repo: the maintenance skills, called in a fixed order, each doing its own job on its own terms. **This skill does none of their work.** What it adds is what no single one of them has — the order, a clean tree and a green gate between steps, a commit per step, and one report over all of them. **Manual invocation only**: a pass never starts because a lockfile looks stale or a README reads long. Step catalogue, preflight recipes and the gate contract: [REFERENCE.md](REFERENCE.md).

## The pass

| #   | Step               | Skill                      | Asked to                                                  |
| :-- | :----------------- | :------------------------- | :-------------------------------------------------------- |
| 1   | Bot requests       | `merge-deps`               | triage and merge what the dependency bot opened           |
| 2   | Dependencies       | `update-deps`              | update in its default range, and report what it holds     |
| 3   | Skills config      | `tituskirch-skills-config` | reconcile the config and check it for drift               |
| 4   | Agent instructions | `write-agent-instructions` | fold other clients' files in, reconcile, cut a grown file |
| 5   | Contributor guide  | `write-contributing`       | reconcile                                                 |
| 6   | README             | `compact-readme`           | compact, where the README has grown                       |
| 7   | Docs               | `write-docs`               | reconcile                                                 |

**The order is the dependency order.** Dependencies come first because they can replace the tools and the skills every later step runs on; the config next, because the writers after it read it; the instruction file and the guide before the README and the docs, which link to them; the docs last, because they describe the result.

**Every call is optional.** A skill that is not installed makes its step **skipped — not installed**: the pass carries on and the report says so. It never imitates a missing skill. A pass with no step left to run stops before it starts.

**Upkeep reconciles what exists; it starts nothing.** A missing config, instruction file, guide, README or docs tree is not created — the report names it, with the skill that scaffolds it ([step catalogue](REFERENCE.md#step-catalogue)). A request may widen that ("and set up what is missing"); then that step's skill scaffolds, on its own plan.

**A request narrows the pass, never a step.** "Only the dependencies", "without the docs" picks steps. What a step does inside is its skill's to decide: this skill passes on the request in the table and nothing more — no range, no scope, no answer to a confirmation.

## Workflow

### 1. Preflight — read-only

- **Resolve the config** and the branch the pass runs on: `pr.base`, else **ask**, naming the remote's branches. Never the branch the session happens to be on ([REFERENCE.md](REFERENCE.md#preflight)).
- **The tree is clean.** Anything modified or untracked → **stop** and name the files. Never stash them, never commit them along: the pass tells a step's changes from the tree's by starting clean.
- **The branch is level with its remote.** Behind → pulling is the plan's first action. Ahead → step 1 is skipped, because a merge on the forge would diverge the branch. Diverged → stop.
- **The gate is known** — the repo's own check command ([contract](REFERENCE.md#running-the-repos-checks)). None declared is a finding the plan states, never a pass.
- **Which steps can run** — installed, and with something to reconcile ([step catalogue](REFERENCE.md#step-catalogue)).

### 2. Plan the pass

Show the branch and its state, the gate command, and every step as **runs** or **skipped** with its reason. One confirmation starts the pass. **It confirms no step's own plan** — each skill still shows its own and waits.

**Plan-only triggers** — "just show me", "dry run", "plan only", "nur den Plan", "nichts ausführen": print the pass plan, run no step.

### 3. Run the steps, one at a time

For each step that runs:

1. **Call the skill** with the request from the table. Its plan and its confirmation reach the human unchanged. A "no" there makes the step **declined** and the pass moves on.
2. **Tree changed → run the gate.** Skip it only where the step's skill ran the same gate on this final tree and reported green. After step 1 merged anything, pull first, then run it: each request was verified on its own head, not all of them together.
3. **Green → commit the step** through `atomic-commit`, on its own plan. **Optional call** — absent, the pass ends here with the tree as it is, because the next step could not tell its changes from these.
4. **Record** the outcome, the commits, what the skill held or could not establish, and its gap report.

### 4. Stop — and leave it readable

| Happens                                                                  | Then                                                                                                     |
| :----------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------- |
| **The gate is red** after a step                                         | Stop. The step's changes stay in the tree, uncommitted. Never commit over red, never revert to get green |
| A step leaves something it cannot finish — a conflict, a half-run update | Stop. Say what state the tree is in                                                                      |
| A step's plan is declined                                                | Not a stop — the next step runs                                                                          |
| A skill reports itself switched off for this repo                        | **skipped — switched off**; the next step runs                                                           |

A stopped pass runs no later step: each one would build on a tree nobody has checked.

### 5. Report

One report over the whole pass, led by its result ([shape](REFERENCE.md#the-report)): per step what it changed and in which commits; what was skipped, declined or stopped, and why; what a skill held back; what is missing and which skill scaffolds it; and how many commits the branch is ahead of its remote. **Nothing was pushed** — say so.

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

- **Manual only.** Start a pass on an explicit request, never because the repo looks due.
- **None of the steps' work is done here.** A missing skill is a skipped step, never a hand-rolled one.
- **A step's confirmation is the human's.** Never answer it, never narrow or widen what a skill decides.
- **Never push, never open a pull request.** A merge happens only inside `merge-deps`, on its own confirmations. Where the branch takes no direct push, branching off before pushing is the user's step — the commits are the same.
- **Never stash, reset, force or bypass a hook** to keep a pass moving. A pass that cannot go on cleanly stops.
- **Attribution-free** — no agent self-naming, no `Generated with`/🤖 line, no session URL.

## Reference

- **Open it at preflight** for the recipes that read the branch, the tree and the distance to the remote, and for what each step needs in order to run: [REFERENCE.md](REFERENCE.md).
- **Open it before the first gate run** — the check-command contract says which command is the gate, what "none declared" means, and where it may run.
- **Open it at the report** for the outcome vocabulary and the report's shape.
