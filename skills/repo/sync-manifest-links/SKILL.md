---
name: sync-manifest-links
metadata:
  summary: Keeps package manifest links current across workspaces.
description: Reconciles project, docs, issues, source, chat and changelog URLs in repo-owned package manifests. Use when package links drift or hosted docs move, standalone or under maintain-repo. Plans changes and confirms them before writing.
allowed-tools:
  - Read
  - Edit
  - Glob
  - Grep
  - Bash(git remote get-url origin)
---

# sync-manifest-links

1. **Find the owners.** Require a clean tree including untracked files. Inventory root manifests, workspace members and repo-owned independent packages using `update-deps`' ownership map. Start with `rg --files --hidden` respecting ignores, then follow workspace declarations, globs and exclusions, workspace inheritance and shared build settings. Exclude dependencies, generated files, caches, vendored examples, inert fixtures, submodules, nested Git repos and links outside the repo. Include root packages and edit shared metadata once, at its owner. Open the [reference](REFERENCE.md).
2. **Plan before editing.** Resolve config, derive URLs and inspect each format's published metadata contract. Cover every owned ecosystem with a supported field, including ones outside the examples. Group proposed additions and replacements by file, with field, old value and proposed value. Report unresolved inputs, unsupported fields and dynamic values whose owner could not be established. A plan-only request ends here. In an attended run wait for confirmation of these changes. Before a standalone write establish the isolated gate and include the local commit in the plan.
3. **Apply the confirmed plan.** Use the caller's tree lock if supplied, else take one with [`templates/worklock.sh`](templates/worklock.sh) `id` and `acquire tree <run> manifest-links`. Stop if held or unreadable. Require a successful `heartbeat tree <run>` before writes and release your own lock on every exit. Immediately before applying, recheck tree cleanliness and compare the raw contents of every target and the inputs used to derive the plan. A change invalidates confirmation. Stop the write and show the revised plan for confirmation. Use format-aware edits and validate the resulting manifests, preserving unrelated values and syntax. A partial failure stops the step with affected paths and the readable, uncommitted diff.
4. **Gate and report.** With `maintain-repo` as caller, return the diff and held items for its gate and commit. Otherwise verify in the runner, then commit locally via `atomic-commit` if installed. If it is missing, report that and keep the diff uncommitted. A red or unavailable gate also leaves the diff uncommitted and names the reason. Push and publication are outside the step.

**Unattended** (`attended: false`), announce and fill missing links. Apply the same limit on an explicit fill-only request. Hold replacements of set URLs, including inherited values. Return the held items for the schedule log. Hold the whole step if it cannot enforce the limit.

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
