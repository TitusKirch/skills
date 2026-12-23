# Tracker — local (files)

Follow **Private project store** in `update-tituskirch-skills`'s REFERENCE when external storage is possible. For confirmed `resolve.issues`, apply **Private delivery** and **Publication proof** in `implement-issue`'s `trackers/local.md` before all ordinary review and sweep rules. Keep the review lease off for both stores.

## Private review

1. Select enabled `awaitingReview` from `list` by priority then number. Require adoption, `check`, journaled handoff, matching `linkage` and fresh authenticated `reconcile` before dispatch and under `review:<number>`. Require `linkage.submitted` at the current head. After a verified PR rebase wait for private resubmission. Use a fresh independent reviewer. Exclude all contributors, including runs planning, linking, replaying, publishing or resubmitting work. Read the approved scope and private evidence, excluding journaled feedback from requirements. Also inspect the bound request's feedback. Never use public comments or issue headings alone as lifecycle proof.
2. Review the exact linked open request diff or each commit in `reconcile.range` against its own parent. On shared branches the last linked commit is the issue head. Gate the containing `tip` under the branch gate lock. Recheck both before verdict and rerun the gate on tip movement. For a justified focused follow-up pass the prior issue head as `since`. After a verified rebase compare linked history and use the full current range when the old head is absent. Hold any unexplained discrepancy.
3. Match completed `history` transitions to issue snapshots and task evidence. Count `awaitingReview` entries for limits and actual journaled review appends for verdict rounds. Check appended headings, reviewer, findings, head and sequence. Ignore imitations in prose. Keep prior blockers and effort across restarts. On missing history report unknown and hold. On retry reuse a proven completed verdict once.
4. Keep all independent checks, readiness and CI requirements. Before ready and again after waits and immediately before verdict recheck approval, hash, hold, handoff and publication proof. For shared work retain the gate through readback. An unavailable gate leaves the issue awaiting review.
5. Keep feedback and hints private regardless of `work.feedback`. No PR comment, formal review, mirror or follow-up publication without separate explicit approval. Hold unsupported required routes. Under the short store lock use **one** `transition` from `awaitingReview` to `changesRequested`, `escalated` or `accepted` with fresh publication evidence, next positive `round` and `feedback` (verdict, full head, gated tip if shared, findings record and all required evidence). The tool appends the heading. Verify state, append and journal before reporting, releasing locks or cleaning up.
6. For a verified merge of the submitted open request in `awaitingReview` or `accepted`, take `review:<number>` then store. `link` authenticated merged evidence with `landed` SHA against the fetched base. Repeat `reconcile` and verify the verdict and state remain unchanged. Never infer a verdict from closure or merge. Report late CI, closed requests, unsupported outcomes and human decisions needing explicit resolution without forcing transitions. Keep unresolved work. For cleanup require the exact verified verdict and linked checkout head.

## Committed files

**A label move updates frontmatter** in the main tree's store. Include any [lease assignment](../REFERENCE.md#lease-assignee) in the same snapshot and commit. Use `assignee: null` for proven removal. Check the claim commit's parent and result and any intervening assignee changes. `work.linear.states` is inert here.

- **Parse, check and update one snapshot in the same invocation**, and preserve the body byte for byte. A body `state:` line satisfies neither selection nor the guard; a malformed or duplicate state aborts without changing the file.
- **Every write runs under the store lock**. Assert the branch and run `sh "$skill/templates/work-loop.sh" unedited "$main" "$f"`. An edit aborts the write. Read state and hold from one snapshot as in **Writing a transition** in `implement-issue`'s `trackers/local.md`; that includes reclaim and out-of-band advance. Preserve the hold when completing your own lease. Commit only the issue file and release the lock before reading the diff or running the gate.
- **Assert first that the main tree is on `pr.base`, and stop loudly where it is not**: a serial implement drain can check an issue branch out in place, and a verdict written then lands on someone else's PR branch. Retry once that drain is back on `pr.base`, or run the checkout under `branch:<name>` (**Which tree is the tracker** in `implement-issue`'s `trackers/local.md`).

**Hint follow-ups** — store writes under the store lock, each one file committed alone, and only for the route the kind's checked value names (**The committed value is the approval** in `REFERENCE.md`):

- **`issue`** — a new issue file without a lifecycle `state:` that a loop selects, deduplicated against the open issue files by the `Hint id: <id>` line.
- **`collect`** — a line appended to the collection's file, which must exist, be open and pass `unedited` as above.

The deduplicating read happens **inside** the store lock, right before the write.
