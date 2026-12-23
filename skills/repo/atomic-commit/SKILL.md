---
name: atomic-commit
metadata:
  summary: Commits session work as atomic Conventional Commits (or just plans).
description: Commits the current session's working-tree changes as a series of atomic Conventional Commits in the repo's own detected conventions (scopes, types, commitlint rules, message language). Always presents the full plan first and commits only after confirmation — the user's, or a calling skill's confirmed plan or approved request that covers the commit; switches to plan-only when asked. Use when the user wants to commit session or feature work, mentions conventional or atomic commits, splitting changes into multiple commits, or says things like "how would you commit this", "just show me the plan", "don't commit yet", "nicht committen".
allowed-tools:
  - Read
  - Grep
  - Glob
  - Bash(jq:*)
  - Bash(printf:*)
  - Bash(mkdir:*)
  - Bash(mktemp -d:*)
  - Bash(dirname:*)
  - Bash(date:*)
  - Bash(cksum:*)
  - Bash(cut:*)
  - Bash(grep:*)
  - Bash(cat:*)
  - Bash(git status:*)
  - Bash(git diff:*)
  - Bash(git log:*)
  - Bash(git rev-parse:*)
  - Bash(git cat-file:*)
  - Bash(git verify-commit:*)
  - Bash(git add:*)
  - Bash(git apply:*)
  - Bash(git commit:*)
---

# atomic-commit

Plan and, with confirmation, create **atomic Conventional Commits** from this session.

Follow [Reading the config](REFERENCE.md#reading-the-config) before work. If `commit: false`, report the opt-out and stop. An absent block uses detection and defaults.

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

### 1. Detect conventions

Use the [convention recipes](REFERENCE.md#detecting-conventions) in the active checkout. Apply enforceable rules and any applicable template first, compatible project guidance and configured exceptions next, then reliable history and names from the changed area. Default to Conventional Commits. Decide scope presence separately from legal names. Reuse an established legal alias or infer a bounded skill, package, app or feature directory, including a new one.

Check the shared [convention cache](REFERENCE.md#convention-cache) before reusing observations. On `--refresh` or an explicit refresh request, bypass the cache, detect conventions fresh and replace the saved observations.

Report evidence and conflicts in the plan. Drop forbidden candidates, omit optional scopes when needed and stop before staging if a required rule is unknown or no message complies. Use `commit.language` over root `language` (default English). Only `match` follows existing subjects.

### 2. Survey the changes

- **A pending merge stops the run here**, plan-only too: where `git rev-parse -q --verify MERGE_HEAD` prints a commit, the next `git commit` finishes that merge, whatever its group leaves out. Name the merge, stage nothing, print no commands: finishing it is the user's.
- `git status --porcelain` + `git diff` (unstaged) + `git diff --staged` + list untracked files.
- Read the diffs so you understand _what_ changed, not just _which files_.
- **Sort every change by where it came from, and show the sort in the plan.** _This session's_ — the changes this conversation made; _already staged by someone else_ — hunks in the index this session did not put there; _origin unknown_ — anything else in the tree. Only the first group is the job by default. A pre-staged hunk is somebody's deliberate selection: it is committed only when the human says so for that hunk, and otherwise **still staged when the run ends** — the same lines added and removed, in the same files.

### 3. Plan atomic commits

- **One logical change per commit.** Split feature vs. fix vs. refactor vs. docs vs. tooling/config vs. tests. If you'd join two changes with the word "and", they are probably two commits.
- **Order by dependency** — deps/config/scaffolding first, then the core change, then tests, then docs/chores. Each commit should ideally leave the tree building.
- **Hunk-level when needed** — if one file mixes concerns, assign individual hunks to different commits ([REFERENCE.md](REFERENCE.md#hunk-level-staging)).
- Pick `type(scope): subject` per group from the detected conventions. Subject = imperative, lowercase, no trailing period, within the max length. Add a body only when the _why_ isn't obvious; when you do, **hard-wrap every body line** to the repo's `body-max-line-length` (100 by default under config-conventional, unless disabled) — one long line is the most common `commit-msg` hook rejection.
- **For release-please, use `feat`/`fix` for changes that should ship and when in doubt.** Use `refactor` only for changes known to have no consumer-visible effect. See [Release-gated repos](REFERENCE.md#release-gated-repos).
- **For a release-impact request or a repo-defined check that applies to the planned commit**, use [Bumpthis commit impact](REFERENCE.md#bumpthis-commit-impact) in a Bumpthis project. Include the advisory in the plan, including plan-only runs.
- Add `Refs #N` only to commits clearly related to the session’s issue. Use the tracker reference outside the forge (`Refs ENG-42` or `Refs <its file’s path>`). Reserve closing for the PR.

### 4. Present the plan (always, before any commit)

Show the detected conventions, then a numbered commit plan: each commit's message and the files/hunks it includes, plus a one-line rationale. Flag any leftover/unassigned changes. Format in [REFERENCE.md](REFERENCE.md#plan-output).

### 5. Commit — or stop

- **Plan-only triggers** ("nicht committen", "nur den Plan", "wie würdest du das committen", "don't commit", "dry run", "just show me"): **stop after the plan** and print the exact `git` commands the user could run. Do **not** run `git commit`.
- **Otherwise**: ask for confirmation, then execute group by group — stage exactly that group's files/hunks, commit, verify with `git diff --cached --stat` before and `git log -1` after. **`git commit` takes the whole index**, so nothing somebody else staged may be in it at that moment: **set it aside and put it back** — save the pre-staged patch, take it out of the index, commit the group, re-apply it ([recipe](REFERENCE.md#committing-beside-somebody-elses-staging)). Never `git reset` it away: a reset keeps no copy. **A commit a hook rejects leaves the index as it was found** — the group un-staged again, the earlier staging back — and the run stops with the hook's message. A declined plan changes neither the tree nor the index.
- **Under a caller whose confirmed plan or approved request already covers the commit**, that approval stands in for this confirmation: show the plan, then commit without asking again. `maintain-repo` commits a step that way after its green gate; `implement-issue` and `handoff` commit inside the contract they were started under. **The scope is the caller's, and no wider**: the changes it names — never a pre-staged hunk, never a file of unknown origin — and a commit only; a push is the caller's to make, where its own contract has one. A call that hands over no such scope is an ordinary one, and asks.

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

- **Never `--no-verify` or `--no-gpg-sign`.** Let husky/commitlint hooks run; respect the repo's **git** setting `commit.gpgsign` (`git config`, not the `commit` section of `.tituskirch-skills.json` — this skill has no key for signing) so signed repos stay signed. If a hook rejects a commit, surface the error and stop.
- Read commit errors before investigating signing. Verify locally with `git cat-file -p <sha>` or `git verify-commit <sha>`. For optional GitHub badges, resolve with `--forge --provider github` and any explicit target. Use only `gh` at the verified host and repository. Bind the effective account ID with `gh api --hostname "$host" user`. Honor requested or delegated identity. On conflict or failure explain the remedy and skip that lookup. Never switch tools or accounts. Check with `gh api --hostname "$host" "repos/$repository/commits/$sha" --jq .commit.verification`.
- **Commit only — never push, amend, or rebase** unless explicitly asked.
- **Keep the message attribution-free** — it describes the change, never the tool that made it. No `Co-authored-by:` naming an assistant, no `Generated with`/🤖 line, no session/permalink URL, no agent self-naming (Claude, Codex, Copilot, Cursor, or any future assistant). Strip it if the harness injects it, regardless of any `attribution` setting.
- **Don't commit secrets.** Scan staged content for `.env`, keys, tokens; warn and exclude.
- **Respect the branch.** If on `main`/`master` and the repo works on feature branches, confirm (or offer to branch) before committing.
- **Keep commits atomic _and_ buildable** — don't split a symbol from its only call site if that breaks the build; note the trade-off when unavoidable.
- **Verify each step.** After every commit, confirm it landed and the remaining tree matches the plan.

## Reference

Read [REFERENCE.md](REFERENCE.md) at step 1 for commitlint, scopes and release gates, at step 3 for mixed-file staging and a worked split, and whenever type, grouping or plan format is unclear.
