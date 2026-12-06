# Tracker — local (files)

The **local files** branch of `report-loop` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `local`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

The issues are **committed markdown files** — `<dir>/NNNN-slug.md`, `<dir>` from `work.local.dir` falling back to `issue.local.dir` and then `.agents/issues`, read in the **main working tree** at its committed state. The layout and frontmatter are the ones `implement-issue`'s `trackers/local.md` states; a per-issue worktree's copy is a checkout artifact this skill does not read.

**A file has no event log, so git is the history.** Every event is the commit that wrote it, and its time is that commit's committer date:

```sh
# Every commit that touched the file, with the lines it added. --follow keeps a renamed file's
# history. The whole history is read: rounds to acceptance and the elapsed spans start before
# the period, so the period is applied to the commit times afterwards, start <= t < end.
git log --follow -p --format='commit %H %cI' -- "$f"
```

- **Issues in scope** — every file in the store with at least one commit inside the period: `git log --format=%cI -1 -- "$f"` dates its latest one, and a file whose latest commit is older than `start` is out.
- **Lifecycle events** — an added `state:` line in the **opening frontmatter** of the commit's version of the file is the move to that state, its value matched to the config keys. A `state:` line in the body is not an event, so read the frontmatter of each version rather than every added line.
- **A key from before the rename is read as the key it became** — `ready` as `approved`, `working` as `implementing`, `reviewRequested` as `awaitingReview`, `needsHuman` as `escalated`, `done` as `accepted` — and keeps the date of the commit that wrote it, so a verdict committed before the upgrade still counts in its own period. A commit that only respells the state, from an old key to the key it became, moves nothing: it is no event, and it adds no verdict.
- **Rounds** — one added `## AI review — round N` heading, dated by the commit that added it. A heading rewritten in place is not a new round.
- **Verdicts** — the category from the `state` the same commit wrote, as **Verdicts** in `REFERENCE.md` reads a label; the findings record or the finding lines from the section, its heading included, as everywhere.
- **Shipped** — not recorded: no store field records the work reaching the default branch, and the report says so.
- **A rewritten history is not this skill's to repair.** A rebase, a squash or a hand-edit moves or merges commits, so the times are the history as it stands; where a file's committed history shows a state with no commit that introduced it, that file is **unreadable** for the label-based metrics.
- **Authority** — the push that brought the commit in: a commit on a branch of this repo came through someone with write access. Uncommitted changes in the store are no record and are not read.
- **Drill-down** — the file path names each issue, and only when the drill-down was asked for.
