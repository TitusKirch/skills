# Tracker — local (files)

The **local files** branch of the work loop — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `local`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

No service, no auth, no network: the issues are **committed markdown files** in the repo, `<dir>/NNNN-slug.md`, one per issue. `<dir>` is `work.local.dir`, falling back to `issue.local.dir` and then to `.agents/issues` — the same two-step fallback `work.linear.team` takes. Why files, and why these answers rather than the plausible alternatives: [ADR-0023](https://github.com/TitusKirch/skills/blob/main/docs/99.adr/0023-back-the-local-tracker-with-committed-files.md).

**The forge axis is untouched.** `local` is a **tracker**, not a forge: the root `forge` key still says where pull requests go, so a repo may file its issues in-tree and open its PRs on GitHub. `work.branch`, the push and the PR keep their meanings — but a store that lives **in the tree** does interact with `work.branch: worktree`, and that is [the next section](#which-tree-is-the-tracker), not an absence of interaction.

## Which tree is the tracker

The issue files are **committed**, so under `work.branch: worktree` — and under `parallel: true`, which _is_ worktrees (**Branch strategy** in `REFERENCE.md`) — every per-issue worktree checks out **its own copy** of `<dir>/NNNN-slug.md` on its own branch. Three copies of an issue are three answers to "what state is it in", and only one of them can be the tracker.

**The store is the main working tree's `<dir>`, resolved absolutely** — the same directory from inside any worktree, and the one path both drains can derive rather than carry. A per-issue worktree's copy is a **checkout artifact: read nothing from it, write nothing to it.** It is a snapshot of the state at branch-off and goes stale the moment the drain advances the issue.

```sh
# The tracker's tree. `git worktree list` always prints the main working tree first,
# and this resolves identically from inside a linked worktree — derived, never carried
# (the same reason the drains derive their worktree paths instead of passing them).
main=$(git worktree list --porcelain | sed -n '1s/^worktree //p')
[ -n "$main" ] || { echo "cannot resolve the main working tree" >&2; exit 1; }
```

Skip that rule and the failure is **silent**, which is the shape this driver is most exposed to:

1. the drain leases `state: 'implementing'` in the store;
2. the worker's worktree, branched off `pr.base` beforehand, still reads `state: 'approved'`;
3. the worker advances to `awaitingReview` in whichever copy its cwd happens to land in — into the worktree, it either commits lifecycle churn onto the PR branch or dirties the tree and trips the clean-tree assert (**Lease & race rules** in `REFERENCE.md`); into the store, the PR branch still carries a stale `approved`;
4. the review drain reads the store, sees no `awaitingReview`, and the issue is **invisible to the review queue** — indistinguishable from a drained one.

Two consequences follow from there being exactly one writable copy:

- **Only one side ever edits the file, so the merge stays clean.** Transitions are written and committed in the main working tree; a per-issue **worktree** carries the issue file exactly as it was cut and no worker ever touches its own copy. A file changed on one side only merges without a conflict — that is precisely what the never-write-the-worktree rule buys, and precisely what is lost the moment a worker edits its own copy.
- **One tree also means one index and one branch tip for every writer.** Workers on different issues, and the review loop beside them, all write and commit transitions in that same main working tree. Two such writes at once can stage each other's file or move the branch tip under each other's commit. So every transition is written under the **store lock** ([Writing a transition](#writing-a-transition)).
- **`branch:<name>` + `parallel: false` escapes the question entirely.** There the shared branch is the main tree's branch and the store and the work are the same checkout, so the rule costs that configuration nothing. **`branch:<name>` + `parallel: true` does not escape it** **Branch strategy** in `REFERENCE.md` says that combination produces its work **in isolated worktrees** and lands it serialized, which is exactly why `branch:dev` + `parallel` is the race-free pairing — so the store is split there precisely as it is under `worktree`, and the rule applies unchanged.

**The remaining cell, `worktree` + `parallel: false`, is the one this rule does not cover — and it is the default pairing**, so it gets a rule of its own rather than an exemption. Per **Branch strategy** in `REFERENCE.md` that combination is _one tree, hops_: the main working tree checks the issue branch out **in place**. The store is the same path in that same tree, so it travels with the branch, and the discriminator is no longer the **tree** but the **branch it currently holds**. Every step of "the store is the main working tree's `<dir>`" is satisfied while the failure happens anyway:

1. the drain writes `state: 'implementing'` in the store while the tree is on `pr.base`;
2. the tree hops onto `ai/0042-…`, and the store — same path, same tree — is now that branch's copy;
3. the worker advances to `awaitingReview`; the write commits onto the **PR branch**, or dirties the tree;
4. the tree hops back to `pr.base`, the review drain reads the store and sees no `awaitingReview` — **invisible to the review queue**, indistinguishable from a drained one. Step 4 of the walkthrough above, reached without breaking a single rule.

**So the store is written only while the tracker's tree is on `pr.base`.** The transition before the hop is written before it, the transition after the work is written after the hop back — never from the issue branch. This is a **rule about ordering, not about paths**, which is why the `$main` resolution above does not catch it, and it holds in every configuration: under `branch:<name>` the shared branch **is** `pr.base`, and under `parallel: true` the drain never leaves it, so the assert below is free there and load-bearing only in the hopping cell.

```sh
# Assert before every store write. $main is the tracker's tree, resolved above;
# $resolved is the config from the resolver. pr.base falls back to the repo's
# default branch, exactly as the branch base does everywhere else.
base=$(printf '%s' "$resolved" | jq -er '.pr.base // empty' 2>/dev/null) || base=
[ -n "$base" ] || base=$(git -C "$main" symbolic-ref --short refs/remotes/origin/HEAD 2>/dev/null | sed 's|^origin/||')
[ -n "$base" ] || { echo "cannot resolve pr.base — refusing to write the store" >&2; exit 1; }

head=$(git -C "$main" rev-parse --abbrev-ref HEAD)
[ "$head" = "$base" ] || { echo "refusing to write the store: $main is on $head, not $base" >&2; exit 1; }
```

An unresolvable base **stops the write** rather than defaulting to one: guessing `main` on a repo whose base is `dev` writes the transition to the wrong branch's copy, which is the same silent failure this section exists to close.

**The assert binds the review drain too**, and that is where this cell costs something. The review loop writes the same store, and it does not hop — so while the implement drain sits on an issue branch, a concurrent review drain's write **fails loudly** instead of landing in that branch's copy. A drain that stops with a message beats one that writes a verdict into a file nobody reads again, but the two loops genuinely do not overlap cleanly here. **Where both drains run against one checkout, prefer `branch:<name>`**: the tree never leaves the shared branch, so the store never moves and the assert is free.

Rejected: **declaring the cell unsupported.** It is the default pairing (`branch` defaults to `worktree`, `parallel` to `false`), so refusing it would make `tracker: local` unusable until a repo configures its way out of a default it never chose. Rejected: **moving the store out of the working tree** for this cell — the issue files are committed by construction ([ADR-0023](https://github.com/TitusKirch/skills/blob/main/docs/99.adr/0023-back-the-local-tracker-with-committed-files.md)), and a store outside the tree is a different tracker, not a fix to this one.

The main working tree is also the one place the two drains agree on **without exchanging state**. A repo whose main tree sits on a branch that lacks `<dir>` is not a special case: the existence check below reports it as the setup problem it is.

## The file

```markdown
---
number: 42
title: 'Add a local file-based issue tracker driver'
state: 'approved'
priority: 'low'
labels: ['feature', 'research']
assignee: null
blockedBy: [38]
parent: null
---

# What problem are you trying to solve?

…the body, exactly as the `issue` skill would have written it for a forge…
```

- **Frontmatter is the tracker's data; the prose is the issue.** Only the fields above are read as tracker state — a line in the body is text, never a relation, a state or a priority, the same split the label-vs-body rule (**Label vs body precedence** in `REFERENCE.md`) draws everywhere else.
- **`state` holds the config key** (`approved`, `implementing`, `awaitingReview`, `reviewing`, `changesRequested`, `escalated`, `accepted`, `blocked`, and the two refinement states `refining` and `awaitingApproval`, which only `refine-issue` writes), **never the `work.labels.*` string.** A file has no label catalog to resolve a string against, so the key — the thing every rule in the loop already reasons about — is what is written. The `labels.*` strings are simply unused here, and `labels.<key>: false` still turns the mechanic off: no file carries that key, so nothing selects on it.
- **`priority` is matched against `work.priorityLabels`** (**Config** in `REFERENCE.md`) — verbatim, or against an entry's segment after a `: ` separator, so a ladder of `priority: high` accepts both `'priority: high'` and a bare `'high'`. **Unmatched or absent ranks lowest**, never highest: an unranked issue must not jump the queue.
- **`assignee`** is what the reconcile's guard (**Reconcile** in `REFERENCE.md`) reads. It is only as distinct as the runner's own git identity, and nothing here proves it is per-runner — so the default-to-shared rule applies unchanged: take the **age-gated** path, never a bare-assignee reclaim.
- **`labels`** is free-form and carries no lifecycle meaning; the loop never writes it. The one writer is `refine-issue`, whose attended `awaitingApproval` record drops the untriaged marker from it (its `trackers/local.md`).
- **Nothing is ever deleted.** `accepted` and `blocked` are states, not removals — a skill never deletes or moves an issue file. Archiving is the repo's own business.
- **Read state only from opening frontmatter.** The first line must be `---`; the next delimiter closes the metadata. Parse the top-level `state` field only inside that block. A body example, nested field or later YAML fence never supplies state. Missing or unclosed frontmatter, duplicate `state` keys, malformed scalars and unknown lifecycle values are errors to report, not an empty queue or permission to proceed.
- **Reading is quote-tolerant; writing is canonical.** Bare, single-quoted and double-quoted scalars denote the same lifecycle key; accept trailing whitespace and paired quotes. An absent field, empty value or YAML `null` means no lifecycle state, never `approved`. Writes emit the single-quoted form. Use an available YAML parser or a bounded parser for this documented scalar format; do not replace parsing with whole-file `grep`.
- **Selection is not a claim.** Re-read that same frontmatter state at the worker's mandatory state decision and immediately before a transition. Every reader — implementation, review, refinement and resume — uses this boundary. A helper defined in an earlier shell call is unavailable in the next: include the parser in the command that uses it, or parse through the current tool directly. Never treat a failed parse as an empty matcher.
- **Approved revision** — the three facts of **Which revision the label approved** in `REFERENCE.md`, read from git: `git log --follow --format='%H %an %aI' -- <file>` names the commit that set `state: approved` and every later commit that touched the prose. A file's authority is the push that brought it in: a revision committed on a branch of this repo came through someone with write access, and one that arrived through a **fork's merge request** is somebody else's text. **An uncommitted change proves no author** — work from the last committed revision, name the uncommitted difference in the report, and take it up only where the operator confirms it in this session.

The `## AI review — round N` heading is different: it is deliberately body content that the review loop counts. Restricting lifecycle reads to frontmatter does not move that history into metadata.

## Resolving the store, and the empty-directory trap

**`local.dir` is repo-relative, so it is never used as a path on its own.** Every command here runs in its own process with **no guaranteed cwd** — and the loop's own verify recipe `cd`s into a worktree — so a bare `"$dir"` resolves against whatever the process happened to inherit: a missing directory in one command and, worse, a _different_ tree's copy in the next. Anchor it, and anchor it to the [tracker's tree](#which-tree-is-the-tracker) rather than the current one:

```sh
# $resolved comes from the resolver — see "Reading the config" in REFERENCE.md.
# $main is the main working tree — see "Which tree is the tracker".
dir=$(printf '%s' "$resolved" | jq -er '.work.local.dir // .issue.local.dir // empty' 2>/dev/null) || dir=
[ -n "$dir" ] || dir=.agents/issues
case "$dir" in /*) store=$dir ;; *) store=$main/$dir ;; esac
[ -d "$store" ] || { echo "tracker is local but $store does not exist" >&2; exit 1; }
```

`$store` — absolute, anchored, existence-checked — is what every recipe below and in `review-issue`'s REFERENCE reads and writes; a bare `$dir` never appears again.

The check is that `$store` **exists**. A missing directory under `tracker: local` is a **setup problem to report**, not an empty queue — the same distinction **Selection query** in `REFERENCE.md` draws for a label the tracker lacks, and it fails the same silent way: a glob that matches nothing reads exactly like a backlog that is done.

## Eligible

Read each issue's opening frontmatter from the absolute, existence-checked `$store`. Select only `approved` or `changesRequested`, dropping a state whose resolved label mechanic is `false`. `refining` and `awaitingApproval` are never selected, whatever `labels.approved` says. A body containing either word or a literal `state:` line has no effect. A parser failure names the file and stops selection; it must not be reported as a drained queue.

Order the matches by `priority` (above), then by `number` — the file tracker's stand-in for creation order, and stable in a way a filesystem listing is not.

## Writing a transition

Every lifecycle move reads, validates and writes **one parsed snapshot in one command**, under the **store lock**: `mkdir "$(git rev-parse --git-common-dir)/tituskirch-skills/work/store.lock"`, with the owner record, run id and release rules of **The single-flight lock** in `REFERENCE.md`. It lives in the common dir because that is the one path every worktree resolves to the same place; for the main working tree it is that tree's own git dir anyway. A held store lock is seconds old, so retry for about a minute, then stop and report. Past the stale window it is probably orphaned: report it with its removal command and never remove it unattended. Keep this run's issue lock (and an implement run's tree lock) in force, then, holding the store lock:

1. Run the main-tree assertion above (the tree is on `pr.base`).
2. Read the issue once; require a complete opening frontmatter block and at most one top-level `state` field. Parse the scalar using the read rules above.
3. Compare the parsed state with the expected `$from` lifecycle key. A missing, malformed, duplicate or different state aborts **before any write**. `$from` and `$to` must be known lifecycle keys; neither comes from issue prose.
4. Change only the frontmatter `state` and `assignee` in that snapshot, serializing strings with valid YAML quoting. Preserve the body byte-for-byte, including any body `state:` examples and review headings. Do not re-read the file with a second, weaker matcher to decide what to overwrite.
5. Write the complete result to a sibling temporary file, then rename it over the issue only after parsing, the expected-state check and serialization all succeed. A failure leaves the original untouched and is reported.
6. Commit exactly that file: `git -C "$main" commit -m '<message>' -- "<the issue file>"`, which commits that path alone whatever else is staged.
7. Release the store lock, on success and on every abort above alike.

The store lock covers steps 1 to 6 and nothing else, with **one exception**: a `brief changed` stop under `branch:<name>` takes it **before** it first reads `HEAD` to move its work onto the kept ref, holds it through the reset and the replay of the store commits, and writes its own way back as steps 1–6 **inside that same hold** before releasing it. A transition another run committed in between — a review verdict on a different issue — would otherwise sit on neither the kept ref nor the replay list and be reset off the branch (**Kept work on a shared branch** in `REFERENCE.md`). That hold is still seconds long, so a writer that finds it held retries as above. The lock is **never** held across verify or the implementation. The parser and guard belong in the **same invocation as the write**, not in an earlier shell process whose variables have disappeared. A successful queue selection is not a substitute for this guard. **This is no cross-clone compare-and-swap:** the single-flight lock in `REFERENCE.md` coordinates consumers sharing a checkout; the reconcile's assignee/age guard has its separately documented scope.

## Referencing the issue from git

Reference the issue by its **path** — `Refs .agents/issues/0042-….md` — and **not** by `#42`. On a repo whose forge is GitHub a bare `#42` renders as a link to an unrelated GitHub issue, which is worse than no reference at all. The branch name needs no new rule: `ai/<ref>-<slug>` with the padded number as the ref (`ai/0042-add-a-local-tracker`), derivable from the filename alone.

**Under `branch:<name>` every transition is a store commit on the shared branch itself** — a commit touching only the issue file, between the work commits of whichever issue is in flight. It is the tracker's state, not anyone's work: the next push to `<name>` carries it whoever makes that push, so the step-4 guard that keeps foreign commits out of a push lets it pass, and a `brief changed` stop moves only the **work** commits onto its kept ref and puts the store commits back on `<name>` before it writes its own way back, all under one hold of the store lock (**A human's `Decided` block on an in-flight issue** in `REFERENCE.md`). A commit that touches the issue file **and** other paths is neither kind and stops either run.

That path is also how a shared branch's commits are found to be this issue's — the reconcile's artifact query (**Binding the pushed artifact** in `REFERENCE.md`) and the review's range and issue head (**Review-after-land** in `review-issue`'s REFERENCE) alike, or the PR whose head is the issue's branch where the repo has a forge. Both run the one `issue-range` recipe: the path compared as **fixed text** on the commit's **reference line** — a line of the message's **footer** that is exactly `Refs <path>`, so a sibling's commit citing this issue's path in its prose, or showing the line as an example in its body, is not this issue's — never the bare id `0042-` — a store commit's message names the issue too — and every **store commit dropped**. The issue's own lease and hand-off are store commits on that branch, often carried out by a sibling's push, and neither is the work: taken for it, the lease reads as a pushed artifact before anything was pushed, and the hand-off as the issue head that the brief record and a confirmation are bound to.

## What is inert here

Repo scope — `work.labels.repo`, in `trackers/linear.md` — (the files are already in the repo), `work.linear.*`, and **Catalog cache** in `REFERENCE.md`. Where the review loop puts its verdict — appended to the issue file, which is also where the round count is read from — is `review-issue`'s REFERENCE.
