# Tracker — local (files)

For `local` follow `update-tituskirch-skills` REFERENCE, **Private project store** first. Hold on unconfirmed external storage, inconsistent directories or failed checks.

## Private tracker

When `resolve` returns a non-null `issues` path, use only the confirmed tool. Read `entries` from `history` and `issues` from `list`, rechecking stable binding, hashes and journal before reporting. Never inspect private Git or infer events from current text.

- Read completed entries in sequence order across all periods. Use `seq` for identity and `time` (UTC seconds) for the window. Ignore unapplied intents. Verify each before/after hash against `prior` and the next completed prior for that number or current read. Missing history, outside edits, pending recovery and broken chains leave dependent metrics unknown. Never repair.
- Compare opening states across verified transitions, including `state` to approved and `refine` to awaitingApproval. Count a review round and verdict only from a completed review move out of `awaitingReview` with its newly appended review section. Use only its delta for findings. Exclude typed states and copied headings. Journal evidence describes activity and grants no authority.
- Use only verified `linkage` for source attribution. Never search by tracker reference, guess a PR or fetch feedback from it. Leave shipping, reviewed heads and usage uncovered without independently bound evidence. Never join clone-wide records on number alone.
- Keep output private and aggregate. Explicit operator drill-down may identify items by number only. Omit paths, raw text, links, run identities and private history from shareable output.

## Committed tracker

Use the main tree's committed `work.local.dir`, then `issue.local.dir`, default `.agents/issues`. Use committer times:

```sh
git log --follow -p --format='commit %H %cI' -- "$f"
```

- Read all history before filtering events to `[start, end)`. Include earlier rounds and elapsed starts. Detect `state` changes only in opening frontmatter.
- **A key from before the rename is read as the key it became** — `ready` as `approved`, `working` as `implementing`, `reviewRequested` as `awaitingReview`, `needsHuman` as `escalated`, `done` as `accepted` — and keeps the date of the commit that wrote it, so a verdict committed before the upgrade still counts in its own period. A commit that only respells the state, from an old key to the key it became, moves nothing: it is no event, and it adds no verdict.
- **Rounds** — one added `## AI review — round N` heading, dated by the commit that added it. A heading rewritten in place is not a new round.
- **Verdicts** — the category from the `state` the same commit wrote, as **Verdicts** in `REFERENCE.md` reads a label; the findings record or the finding lines from the section, its heading included, as everywhere.
- **Shipped** — not recorded: no store field records the work reaching the default branch, and the report says so.
- **A rewritten history is not this skill's to repair.** A rebase, a squash or a hand-edit moves or merges commits, so the times are the history as it stands; where a file's committed history shows a state with no commit that introduced it, that file is **unreadable** for the label-based metrics.
- **Authority** — the push that brought the commit in: a commit on a branch of this repo came through someone with write access. Uncommitted changes in the store are no record and are not read.
- **Drill-down** — the file path names each issue, and only when the drill-down was asked for.
