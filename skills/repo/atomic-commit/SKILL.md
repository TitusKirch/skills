---
name: atomic-commit
metadata:
  summary: Commits session work as atomic Conventional Commits (or just plans).
description: Commits the current session's working-tree changes as a series of atomic Conventional Commits in the repo's own detected conventions (scopes, types, commitlint rules, message language). Always presents the full plan first and commits only after confirmation — the user's, or that of a calling skill whose confirmed plan already covers the commit; switches to plan-only when asked. Use when the user wants to commit session or feature work, mentions conventional or atomic commits, splitting changes into multiple commits, or says things like "how would you commit this", "just show me the plan", "don't commit yet", "nicht committen".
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

Resolve config before indexing `commit.*` or acting. On `commit: false`, report the opt-out and stop. An absent block takes detection and defaults.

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

Conventions are **repo-wide, not branch-specific**, and change rarely — so cache them per-repo instead of re-detecting every run. The cache is **shared across TitusKirch skills** (e.g. `pull-request` reads the same convention for its PR title) at `$(git rev-parse --git-common-dir)/tituskirch-skills/conventions`. Before sampling, check for a fresh cache there: **what the commitlint config says is reused on a config-hash match regardless of age; what was read off the history — scopes, types, scope words, language — is reused for three days, whatever the hash says**. Re-detect with the recipes below — and rewrite the cache — when it is missing, the config hash differs, the history sample is older than that, or the user asks to refresh ("neu prüfen", "refresh", "--refresh"). Cache mechanics, the shared namespace, and the one-time migration from the old `atomic-commit-cache`: [REFERENCE.md](REFERENCE.md#convention-cache).

Load the [resolved config](REFERENCE.md#reading-the-config). Each setting follows **config → detected/native → built-in default**. Read `commit.language` or the root `language`, `commit.scopes`, `commit.scopeVocab` and `commit.instructions`. Effective commitlint rules take precedence over config preferences.

- **Scopes on/off** — `commit.scopes` wins when set (`true`/`false`); on `auto` (the default) sample `git log --pretty='%s' -n 80` and count subjects matching `type(scope):` vs `type:` (majority wins; ties or thin history fall back to a commitlint `scope-enum`, else off). A commitlint `scope-enum`/`scope-empty` rule overrides either way.
- **Types & scopes in use** — collect the types and scope words already present and prefer them; union the scope words with `commit.scopeVocab` when set, dropping any the commitlint `scope-enum` forbids.
- **Scope drift (soft signal)** — if a scope is absent from a configured `commit.scopeVocab`, note it once in the plan and point to `tituskirch-skills-setup` for updating the vocabulary. Commitlint's `scope-enum` still decides which scopes are legal.
- **commitlint** — look for `commitlint.config.*`, `.commitlintrc*`, or a `commitlint` key in `package.json`. If found, treat its rules (`type-enum`, `scope-enum`, `header-max-length`, `subject-case`, `body-max-line-length`) as hard constraints — **the effective ones**, presets and overrides resolved by commitlint itself where it is installed ([recipe](REFERENCE.md#commitlint-config)); never a limit remembered from another tool.
- **Language** — `.tituskirch-skills.json` `commit.language` (then root `language`) if set, else match the language of existing subjects; default to English.
- **Instructions** — when `commit.instructions` is set, apply its free-text guidance to subject/body wording; it never overrides commitlint or the release-type rules below.

Exact detection recipes: [REFERENCE.md](REFERENCE.md#detecting-conventions).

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
- **Changes that _could_ be release-relevant must be `feat`/`fix` — when in doubt, never `refactor`.** Under release-please (`release-please-config.json`, `.release-please-manifest.json`, or a release-please workflow), **only `feat:`/`fix:` cut a release and reach the changelog**; `refactor`/`chore`/`perf`/… ship nothing and stay invisible to users. The error is asymmetric: a change mis-typed `refactor` is silently dropped from the release, far worse than a noisy changelog. Reserve `refactor` for changes you are certain are effect-free and invisible to consumers; when the changed files _are_ the shipped product (a skills/library/template repo), improving them is a `feat`/`fix`, never a `refactor`. Details: [REFERENCE.md](REFERENCE.md#release-gated-repos).
- **Reference the issue when in issue context.** If this session is clearly working on a specific issue (it came up, or the `issue` skill created/updated it), add a `Refs #N` footer to the commit(s) that relate to it — for an issue the forge does not hold, its tracker's own reference (`Refs ENG-42`, a local issue's `Refs <its file's path>`), since its number is another issue's on the forge. Reference only, not `Closes` (closing is the PR's job). Don't tag unrelated commits.

### 4. Present the plan (always, before any commit)

Show the detected conventions, then a numbered commit plan: each commit's message and the files/hunks it includes, plus a one-line rationale. Flag any leftover/unassigned changes. Format in [REFERENCE.md](REFERENCE.md#plan-output).

### 5. Commit — or stop

- **Plan-only triggers** ("nicht committen", "nur den Plan", "wie würdest du das committen", "don't commit", "dry run", "just show me"): **stop after the plan** and print the exact `git` commands the user could run. Do **not** run `git commit`.
- **Otherwise**: ask for confirmation, then execute group by group — stage exactly that group's files/hunks, commit, verify with `git diff --cached --stat` before and `git log -1` after. **`git commit` takes the whole index**, so nothing somebody else staged may be in it at that moment: **set it aside and put it back** — save the pre-staged patch, take it out of the index, commit the group, re-apply it ([recipe](REFERENCE.md#committing-beside-somebody-elses-staging)). Never `git reset` it away: a reset keeps no copy. **A commit a hook rejects leaves the index as it was found** — the group un-staged again, the earlier staging back — and the run stops with the hook's message. A declined plan changes neither the tree nor the index.
- **Under a caller whose confirmed plan already covers the commit**, that confirmation stands in for this one: show the plan, then commit without asking again. `maintain-repo` commits a step that way after its green gate; `implement-issue` and `handoff` commit inside the contract they were started under. **The scope is the caller's, and no wider**: the changes it names — never a pre-staged hunk, never a file of unknown origin — and a commit only; a push is the caller's to make, where its own contract has one. A call that hands over no such scope is an ordinary one, and asks.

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
- **Don't assume signing is broken.** A failing `git commit` is almost always a hook (commitlint message format), not signing — read the actual error. `git log --show-signature` printing `N` / "allowedSignersFile" locally is not a failure: the commit is still signed — confirm with native git via `git cat-file -p <sha>` (look for a `gpgsig` header) or `git verify-commit <sha>` (SSH signatures need `gpg.ssh.allowedSignersFile` configured to verify). GitHub's server-side "verified" badge has no native-git equivalent — for that, fall back to `gh api repos/<owner>/<repo>/commits/<sha> --jq .commit.verification`. It asks: the call names a commit, so no exact rule covers it, and a `gh api` prefix would pre-approve every API write alongside this read.
- **Commit only — never push, amend, or rebase** unless explicitly asked.
- **Keep the message attribution-free** — it describes the change, never the tool that made it. No `Co-authored-by:` naming an assistant, no `Generated with`/🤖 line, no session/permalink URL, no agent self-naming (Claude, Codex, Copilot, Cursor, or any future assistant). Strip it if the harness injects it, regardless of any `attribution` setting.
- **Don't commit secrets.** Scan staged content for `.env`, keys, tokens; warn and exclude.
- **Respect the branch.** If on `main`/`master` and the repo works on feature branches, confirm (or offer to branch) before committing.
- **Keep commits atomic _and_ buildable** — don't split a symbol from its only call site if that breaks the build; note the trade-off when unavoidable.
- **Verify each step.** After every commit, confirm it landed and the remaining tree matches the plan.

## Reference

**Open it at step 1** for the recipes that read a repo's conventions instead of assuming them — the commitlint rules in force, the scope vocabulary, and whether the repo is release-gated. **At step 3, the moment one file carries two concerns**, for the hunk-level staging mechanics and a worked split of exactly that. **Whenever a commit's type or grouping is not obvious**, for the type catalogue, the grouping heuristics and the plan's output shape: [REFERENCE.md](REFERENCE.md).
