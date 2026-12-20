---
name: pull-request
metadata:
  summary: Opens a pull request (GitLab, a merge request) from the current branch; forge and host chosen by config.
description: Creates a pull request — on GitLab, a merge request — from the current branch in the repo's own conventions, with an umbrella Conventional-Commits title and a body from the repo's own template. Forge per-repo by config (root `forge`) — GitHub via gh, GitLab via glab — against a host resolved per repo, self-hosted included. Presents the full plan first and creates only after confirmation; plan-only when asked. Updates your own existing PR instead of duplicating, and never touches PRs opened by others or automation. Recognises a branch stacked on another open PR's branch and bases the PR there rather than on the trunk, stopping where the chain cannot be read cleanly. Use when the user wants to open, create, or raise a pull request or merge request, mentions a PR/MR or a conventional PR, or says things like "open a PR", "create a pull request", "PR erstellen", "mach einen PR".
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
  - Bash(gh api user --jq .login)
  - Bash(glab mr list:*)
  - Bash(glab repo view:*)
  - Bash(glab api user)
---

# pull-request

Preview and publish a GitHub PR or GitLab MR, or update your own, using repo conventions.

Resolve config before acting. On `pr: false`, report the opt-out and stop. An absent block takes defaults.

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

## Workflow

### 1. Detect conventions (read the repo — never assume)

- **Forge and host** — from the root `forge` key (`github` → `gh`, `gitlab` → `glab`; anything else → say it isn't supported and stop) plus the host resolved per repo: `forgeHost`, else the `origin` remote, else whatever the CLI is already authenticated against ([REFERENCE.md](REFERENCE.md#the-forge-and-its-host)). Confirm the repo is reachable — `gh repo view --json nameWithOwner,defaultBranchRef`, or `glab repo view` against the resolved host. If it fails (no remote on that forge, wrong host, CLI not authenticated), **stop** and name the host it tried.
- **Base ← head** — base = `pr.base` from `.tituskirch-skills.json` if set, else `defaultBranchRef.name`; head = current branch (`git branch --show-current`). Never hardcode `main`/`dev`; let the user override it in the plan.
- **Refresh** — `git fetch origin`, **also where the user named the base**: step 2 compares the head with its published copy. A head published on another remote: that one too. Always the whole remote, so a branch not pushed yet is no error. It asks — it is deliberately not pre-approved; declined or failing, go on with the refs on hand and say so in the plan.
- **Stacked branch?** — a branch built on **another open PR's branch** belongs on _that_ branch, not the trunk: based on the trunk, its diff carries the other PR's unmerged commits as if this change had made them, and nothing errors to say so. So before settling the base, check whether an open PR's head branch is an **ancestor** of this one; the **nearest** such branch is the base. Where the chain can't be read cleanly — an ambiguous parent, or one rebased out from under this branch — **stop and say so** instead of opening a mis-based PR. A candidate that provably _can't_ be the parent is **skipped, never a refusal**: cross-fork PRs (stacks are same-repo only), a branch still unfetchable, one whose tip is already on the trunk — refusing on those would block a branch stacked on nothing. A base the user named explicitly wins outright and needs no stack check. Detection, the refusal cases, and why this reads git rather than the stacks preview API: [REFERENCE.md](REFERENCE.md#stacked-branches).
- **Template** — the forge's own convention first: on GitHub `.github/pull_request_template.md`, `.github/PULL_REQUEST_TEMPLATE.md`, `.github/PULL_REQUEST_TEMPLATE/*.md` or a root/`docs/` variant; on GitLab `.gitlab/merge_request_templates/*.md`. Fall back to the other forge's directory only when the current forge's yields nothing — a migrated repo often keeps both. Use the file verbatim as the body skeleton; if none, fall back to Summary / Changes / Related issues.
- **Title convention** — Conventional Commits when the repo uses them. Read it from the **shared convention cache** (`$(git rev-parse --git-common-dir)/tituskirch-skills/conventions`, written by `atomic-commit` or by this skill); if it is missing/stale, detect it (commitlint config + history) and write the block yourself. Honor the cached `header_max_length` for the title — PR titles are commonly linted too. `pr.title.convention: plain` in `.tituskirch-skills.json` forces a non-Conventional title.
- **Existing PR / MR** — `gh pr list --head <branch> --state open`, or `glab mr list --source-branch <branch>`, and check its author (step 5).
- **Config** — `.tituskirch-skills.json` at the repo root (optional, committed) can set `pr.base`, `pr.title.convention`, `pr.instructions` (free-text wording guidance for title/body), `pr.language` (a per-skill language override), the shared `language`, and the root `forge` / `forgeHost` pair. Resolve it via [`templates/resolve-config.sh`](templates/resolve-config.sh), never by reading the raw file ([REFERENCE.md](REFERENCE.md#reading-the-config) states how). Keys: [REFERENCE.md](REFERENCE.md#config).

Detection recipes and the shared cache: [REFERENCE.md](REFERENCE.md#detecting-conventions).

### 2. Gather the branch's content

- Commits since base: `git log HEAD --not <bases> --` (subjects and bodies for the summary).
- Change shape: `git merge-base HEAD <bases>`, then `git diff --stat <that commit> HEAD`.
- Both read the base **step 1 resolved** — on a stacked branch that is the branch below, so the summary and the diff describe this layer alone. `<bases>` is `<remote>/<base>` of the repository the PR goes to where step 1 fetched that ref; otherwise `<base>` and, where it exists, that ref, since either can be behind; on a stack `origin/<base>` alone, as checked. Where both are read and `<base>` holds commits that ref lacks, one plan line names them: unless landed, the PR brings them too. No fetch beyond step 1's, declined or not.
- Linked issues: scan commit messages and the branch name for `#123` / `Closes #…` / `Fixes #…` / another tracker's reference (`ENG-42`, a local issue's path).
- If the branch isn't pushed (or its upstream is behind), offer to `git push` first — the create call needs the head on the remote. Ask before pushing. Where the head is published and `git log <remote>/<head> --not HEAD --` lists commits, ask the remote: where `git ls-remote <remote> refs/heads/<head>` exits 0 without a row, the head was deleted and the branch isn't pushed. Otherwise **stop** and name them: the PR would bring them, the plan would not.

### 3. Build the PR

- **Title (umbrella, Conventional)** — one commit → its subject; multiple → a single summarising `type(scope): subject` over the whole branch (dominant type wins; shared scope or none; mark breaking with `!`), within the header limit. Heuristics: [REFERENCE.md](REFERENCE.md#title-derivation-umbrella).
- **Body** — lead the template's first suitable narrative field with the observed problem or engineering constraint. Describe the resulting behavior and give brief observed verification in the template's fields. Name any unverified claims and flag missing evidence or a missing problem statement in the plan. Follow [Body — filling the template](REFERENCE.md#body--filling-the-template) for every preview, new request and body update.

### 4. Present the plan (always, before creating)

Show: title · `base ← head` · the forge and, when it is not the forge's public one, the **host** · ready/draft · existing-PR status · the rendered body. Where the base is another PR's branch, say so on the `base ← head` line: the merge is gated on the PR below. Flag anything missing (unpushed branch, guessed base, no linked issue). Format in [REFERENCE.md](REFERENCE.md#plan-output).

### 5. Create — update your own — or stop

- **Plan-only triggers** ("nur den Plan", "don't create", "dry run", "just show me", "nicht erstellen"): print the exact create/edit command for the resolved forge and stop.
- **No existing one** → after confirmation: `gh pr create --base <base> --head <branch> --title … --body-file …`, or `glab mr create --target-branch <base> --source-branch <branch> --title … --description …`. Use `--draft` for a draft request. Otherwise use the ready default.
- **An open one you opened** (author == `gh api user --jq .login` / `glab api user | jq -r .username`) → offer to **update its body**: `gh pr edit <n> --body-file …` or `glab mr update <iid> --description …`. Don't change its title, base, or draft state unless asked.
- **One opened by anyone else or by automation** (e.g. a `dev → main` rollup) → **leave it untouched**. Report its number and author, then stop.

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

- **Two forges, one host resolution.** The root `forge` key selects the driver — `github` (`gh`) or `gitlab` (`glab`) — and the host is resolved per repo, never once per session. Never fall back to raw `git` plumbing, and never quietly serve a `gitlab` repo the GitHub path because `github` is the default.
- **Speak the forge's vocabulary.** On GitLab it is a merge request, a source branch, a target branch and `!42`; on GitHub a pull request, a head, a base and `#42`. The trigger phrases stay bilingual — "open a PR" on a GitLab repo means the MR — but the title, body, plan and report follow the forge the run is pointed at.
- **Keep the title/body attribution-free** — no `Generated with`/🤖 line, no session/permalink URL, no agent self-naming (Claude, Codex, Copilot, Cursor, or any future assistant). Strip it if the harness injects it.
- **Only ever touch your own PR.** Never edit another user's or automation's, and never open a duplicate.
- **Never force-push; never merge** unless explicitly asked. Push the head branch only after confirmation.
- **No secrets in the body.** Scan the summary and diff for `.env`, keys, tokens; warn and exclude.
- **Never guess a stacked base — and never refuse over a candidate that was never the parent** (step 1): a wrong diff costs more to unpick than a run that asked. **Read stacks, never write them:** this skill does not create, extend, dissolve or reorder a stack, and it never re-targets an existing PR's base — moving a base belongs to the human, or to GitHub: in a confirmed stack when the PR below merges, and outside any stack when the merged branch is deleted. Where neither happens, nothing moves it at all.

## Reference

**Open it at step 1** for the per-forge detection recipes and how the forge and its host are resolved, and, on **any branch whose base the user did not name**, for the stacked-branch reading and its refusal cases: basing a PR wrongly fails silently, so that check runs unasked. **At step 3** for the umbrella-title heuristics and the template-filling rules, **at step 4** for the plan's exact shape: [REFERENCE.md](REFERENCE.md).
