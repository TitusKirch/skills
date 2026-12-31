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

- Apply [The forge and its host](REFERENCE.md#the-forge-and-its-host) before any forge read.
- Resolve [config](REFERENCE.md#config) via [the resolver](templates/resolve-config.sh) per [Reading the config](REFERENCE.md#reading-the-config).
- For explicit stack creation or append follow [Native GitHub stacks](REFERENCE.md#native-github-stacks). Ordinary parent discovery grants no stack operation.
- **Base ← head** — named base, else nearest [stack parent](REFERENCE.md#stacked-branches), `pr.base`, `dev`, remote default, in order. Head is `git branch --show-current`.
- Always [refresh](REFERENCE.md#forge--base-branch) the verified base remote without asking, even for named bases. Exit 1 means missing base, stop. For a separate push remote run `sh "$skill/templates/fetch-base.sh" <that remote> <head>` too (exit 1 means missing head). Other failures use the reported or resolved base and available refs for preview only. Flag stale data. Stop on ambiguous or divergent parents.
- Apply [template precedence](REFERENCE.md#merge-request-template) and [title rules](REFERENCE.md#title-convention). Show sources and conflicts. [List](REFERENCE.md#existing-pr--mr-and-who-owns-it) every affected open request with author and actual base.

### 2. Gather the branch's content

- Commits since base: `git log HEAD --not <bases> --` (subjects and bodies for the summary).
- Change shape: `git merge-base HEAD <bases>`, then `git diff --stat <that commit> HEAD`.
- Use full ref names against the immediate base to describe this layer alone. `<bases>` is `refs/remotes/<remote>/<base>` when fetched (required on stacks). Otherwise use `refs/heads/<base>` plus any remote ref and flag local-only base commits the PR would include. No further fetch.
- Scan commits and branch for issue references, including external keys and local paths.
- Check `git ls-remote <remote> refs/heads/<head>`. Exit 0 without rows means unpublished despite cached refs. On failure report local evidence only. Plan one push for absent or behind tips. Stop and name extra published commits from `git log refs/remotes/<remote>/<head> --not HEAD --`.

### 3. Build the PR

Validate the branch [title](REFERENCE.md#title-derivation-umbrella). Use the first suitable field for the problem, then describe behavior and observed verification. Apply [template and evidence rules](REFERENCE.md#body--filling-the-template) to previews, creation and updates.

### 4. Present the plan (always, before creating)

[Show](REFERENCE.md#plan-output) title, `base ← head`, forge, host, repository, GitHub login if applicable, ready/draft, existing PR status, the push (remote, branch, SHA, new or updated) and rendered body. Include the [route](REFERENCE.md#creating-and-updating), checkout, both repository IDs, full SHA and all effects including implicit push, automatic or separate thread linking and stack settings. Mark a PR base branch and its merge prerequisite on the branch line. Flag gaps such as a guessed base or missing issue.

### 5. Create — update your own — or stop

1. Plan-only (“dry run”, “nur den Plan”) overrides approval. Show exact operations and inputs, then stop.
2. Foreign or automated owner, multiple matches or failed lookup → report numbers, authors and bases. No push or write.
3. Ask once about the previewed push and create or edit. Skip the question only for an explicit no-question request, approved task including publication, or caller specifying repo, base, head, task and draft status. A bare PR request or unscoped call needs confirmation. Implementation, commit or push alone grants no PR. Stay within scope through that PR.
4. Ask again for changed repo, actor, base or head, unverified scope, unrelated commits or expansion. Implicit choices cover the resolved base (including a unique parent) and repository unless pushing across forks. Wording, a newer base tip and same-task commits alone do not expand scope. Unattended, report approval gaps and stop.

Follow [Creating and updating](REFERENCE.md#creating-and-updating) for each request. Create ready unless a draft is required. Reuse an owned match. Preserve title, base, draft state and others’ text unless explicitly authorized to change them. On drift stop, show the revised plan and reassess approval.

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

## Guardrails

- **Use the verified driver.** Keep repository roles and approval bound to this run’s destination.
- **Speak the forge's vocabulary** in title, body, plan and report: merge request, source and target branch and `!42` on GitLab, pull request, head, base and `#42` on GitHub. "Open a PR" on a GitLab repo means the MR.
- **Keep the title/body attribution-free** — no `Generated with`/🤖 line, no session/permalink URL, no agent self-naming (Claude, Codex, Copilot, Cursor, or any future assistant). Strip it if the harness injects it.
- **Never force-push; never merge** unless explicitly asked. An approval to publish includes neither.
- **No secrets in the body.** Scan the summary and diff for `.env`, keys, tokens; warn and exclude.
- **Preserve existing PR bases.** Only explicit native stack mode may change stack membership. Stack creation and append use the existing bases, in order.

## Reference

Read [REFERENCE.md](REFERENCE.md) at step 1. Return at step 3 for title and template rules and step 4 for plan format.
