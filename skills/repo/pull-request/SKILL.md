---
name: pull-request
metadata:
  summary: Opens a pull request (GitLab, a merge request) from the current branch; with a verified repository destination.
description: Creates a pull request — on GitLab, a merge request — from the current branch in the repo's own conventions, with a title covering the branch and a body from the repo's own template. Verifies the repository on GitHub or GitLab, including self-hosted instances. Shows the full plan first, then asks once for the push and the request, unless an approved task or a calling skill already covers them; plan-only when asked. Updates your own existing PR instead of duplicating, and never touches PRs opened by others or automation. Finds the immediate base of a dependent branch. On explicit request, creates or extends a native GitHub PR stack. Use when the user wants to open, create, or raise a pull request or merge request, mentions a PR/MR or a conventional PR, or says things like "open a PR", "create a pull request", "PR erstellen", "mach einen PR".
allowed-tools:
  - Read
  - Grep
  - Glob
  - Bash(jq:*)
  - Bash(printf:*)
  - Bash(mkdir:*)
  - Bash(date:*)
  - Bash(ls:*)
  - Bash(head:*)
  - Bash(cksum:*)
  - Bash(cut:*)
  - Bash(grep:*)
  - Bash(git rev-parse:*)
  - Bash(git branch --show-current:*)
  - Bash(git merge-base:*)
  - Bash(git log:*)
  - Bash(git diff:*)
  - Bash(gh pr list:*)
  - Bash(gh pr view:*)
  - Bash(gh pr diff:*)
  - Bash(gh repo view:*)
  - Bash(glab mr list:*)
  - Bash(glab repo view:*)
---

# pull-request

Preview and publish a GitHub PR or GitLab MR, or update your own, using repo conventions.

Resolve config before acting. On `pr: false`, report the opt-out and stop. An absent block takes defaults.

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

### 1. Detect conventions (read the repo — never assume)

- Apply [The forge and its host](REFERENCE.md#the-forge-and-its-host) before any forge read. Use only `gh` for GitHub.
- **Explicit native stack request** — follow [Native GitHub stacks](REFERENCE.md#native-github-stacks) after resolving the repository. Detecting a parent during ordinary PR creation grants no stack operation.
- **Base ← head** — the base the user names, else a stack parent, else `pr.base`, else `dev`, else the remote's default. Head is the current branch (`git branch --show-current`).
- **Refresh** — run the [base recipe](REFERENCE.md#forge--base-branch) for the verified base remote without asking, **also where the user named the base**. It fetches every branch, since step 2 needs the published head and stack parents, and gives the base with its source to show. Stop on exit 1: the base is missing on the remote. For a head published on another remote also run `sh "$skill/templates/fetch-base.sh" <that remote> <head>`, where exit 1 only means that the head is gone. On any other failure, such as a lost connection or a blocked command, plan with the base it names, else the resolver's, and the refs on hand, say so and ask at step 5.
- **Stacked branch?** — without an explicit base, find the nearest open same-repo PR whose head this branch builds on. Stop on ambiguous or out-of-sync parents. Skip forks, missing remote heads and heads already on the trunk. See [Stacked branches](REFERENCE.md#stacked-branches) for the read-only recipe and plan notes.
- **Template** — the forge's own convention first, the other forge's only when that yields nothing ([paths](REFERENCE.md#merge-request-template)). Use the file verbatim as the body skeleton; if none, fall back to Summary / Changes / Related issues.
- **Title convention** — read the enforced rules and selected template first. Then apply compatible guidance and exceptions, infer from commit conventions, or default to Conventional. Show the sources and conflicts in the plan. [Recipe](REFERENCE.md#title-convention).
- **Existing PR / MR** — list every open one from the pushed branch with its author and actual base ([lookup](REFERENCE.md#existing-pr--mr-and-who-owns-it)).
- **Config** — resolve the optional root config via [`templates/resolve-config.sh`](templates/resolve-config.sh), never by reading the raw file ([how](REFERENCE.md#reading-the-config), [keys](REFERENCE.md#config)).

Detection recipes and the shared cache: [REFERENCE.md](REFERENCE.md#detecting-conventions).

### 2. Gather the branch's content

- Commits since base: `git log HEAD --not <bases> --` (subjects and bodies for the summary).
- Change shape: `git merge-base HEAD <bases>`, then `git diff --stat <that commit> HEAD`.
- Both read the base **step 1 resolved** — on a stacked branch that is the branch below, so the summary and the diff describe this layer alone. Always use full names, since a local branch can be called `origin/dev`. `<bases>` is `refs/remotes/<remote>/<base>` of the repository the PR goes to where step 1 fetched that ref; otherwise `refs/heads/<base>` and, where it exists, that ref, since either can be behind; on a stack the verified base remote’s ref alone. Where both are read and the local one holds commits that ref lacks, one plan line names them: unless landed, the PR brings them too. No fetch beyond step 1's, blocked or not.
- Linked issues: scan commit messages and the branch name for `#123` / `Closes #…` / `Fixes #…` / another tracker's reference (`ENG-42`, a local issue's path).
- Ask the remote for the published head: `git ls-remote <remote> refs/heads/<head>`. Exit 0 without a row means that the branch isn't pushed, whatever ref or upstream is left here. On another exit read the refs on hand and say so. If it isn't pushed or the published head is behind, plan the `git push` for step 5: the create call needs it. Where it is published and `git log refs/remotes/<remote>/<head> --not HEAD --` lists commits, **stop** and name them: the PR would bring them, the plan would not.

### 3. Build the PR

- **Title** — summarize the branch and validate the result against the [title rules](REFERENCE.md#title-derivation-umbrella). Apply language independently of style.
- **Body** — lead the template's first suitable narrative field with the observed problem or engineering constraint. Describe the resulting behavior and give brief observed verification in the template's fields. Name any unverified claims and flag missing evidence or a missing problem statement in the plan. Follow [Body — filling the template](REFERENCE.md#body--filling-the-template) for every preview, new request and body update.

### 4. Present the plan (always, before creating)

[Show](REFERENCE.md#plan-output) title, `base ← head`, forge, host, repository, GitHub login if applicable, ready/draft, existing PR status, the push (remote, branch, SHA, new or updated) and rendered body. Mark a PR base branch and its merge prerequisite on the branch line. Flag gaps such as a guessed base or missing issue.

### 5. Create — update your own — or stop

Check in this order:

- **Plan-only triggers** ("nur den Plan", "don't create", "dry run", "just show me", "nicht erstellen") win over any approval: print the exact push and create/edit commands for the resolved forge and stop.
- **Any open one from this branch by anyone else or by automation** (e.g. a `dev → main` rollup), **several, or a failed lookup** → leave them untouched, push nothing to their head, report number, author and base, then stop.
- **Approval** — covers the push plus the create or body edit for this repository and branch, and ends with that PR. Exactly one of:
  - one confirmation of the shown plan. A bare "open a PR" or `/pull-request` gets this question.
  - a direct request to open it without asking.
  - a task the operator approved that includes opening the PR, such as "fix this and open a PR". Approval to implement, commit or push alone includes none.
  - a calling skill that states its own scope: repository, base, head, issue or task, draft or ready. **Never go wider.** `implement-issue` hands over its issue branch and draft PR, also on rework. A call without scope, such as `release`'s, asks.

  Under the last three, show the plan and publish without another question.

- **A real difference** asks again: another repository, account, base (also an existing request's) or head, commits outside the task, a clearly larger scope, or a failed fetch that leaves this unchecked. An unnamed base covers the resolved one, including a uniquely detected stack parent. An unnamed repository covers the verified destination, unless base and push repositories differ (a fork). Title and body wording, a newer base tip and further commits for the same task are no difference.
- **Unattended** without an approval, or on a real difference: report the plan and the reason, write nothing.

Then publish. Recheck destination, account, head and existing requests before each write. A change needs a fresh plan, judged against the approval again.

- **Push** only the planned SHA to its branch. A rejected push stops the run.
- **No existing one** → [create it](REFERENCE.md#creating-and-updating), ready unless a draft was requested. If this fails after the push, keep the branch and name the missing step. A retry looks for an existing PR first.
- **An open one you opened** (author == `$me` of the lookup) → **update its body**, never open a duplicate. Keep text others added to the live body. Don't change its title, base, or draft state unless asked.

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

## Guardrails

- **Use the verified driver.** Keep repository roles and approval bound to this run’s destination.
- **Speak the forge's vocabulary** in title, body, plan and report: merge request, source and target branch and `!42` on GitLab, pull request, head, base and `#42` on GitHub. "Open a PR" on a GitLab repo means the MR.
- **Keep the title/body attribution-free** — no `Generated with`/🤖 line, no session/permalink URL, no agent self-naming (Claude, Codex, Copilot, Cursor, or any future assistant). Strip it if the harness injects it.
- **Never force-push; never merge** unless explicitly asked. An approval to publish includes neither.
- **No secrets in the body.** Scan the summary and diff for `.env`, keys, tokens; warn and exclude.
- **Preserve existing PR bases.** Only explicit native stack mode can link PRs. Stack creation and append use the existing bases, in order.

## Reference

Read [REFERENCE.md](REFERENCE.md) at step 1. Return at step 3 for title and template rules and step 4 for plan format.
