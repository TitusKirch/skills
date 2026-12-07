# Tracker — local (files)

The **local files** branch of `review-issue` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `local`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

**A "label move" here is a frontmatter write.** The same transitions in the same order — lease first (`awaitingReview → reviewing`, writing `assignee`), verdict after — each one rewritten top-level `state:` line of the opening frontmatter, guarded by the parsed state it expects to replace and committed by a `mv`, in the **main working tree's** store, never the current worktree's copy. `work.linear.states` is inert: the verdict writes the lifecycle key and nothing else.

- **Parse, check and update one snapshot in the same invocation**, and preserve the body byte for byte. A body `state:` line satisfies neither selection nor the guard; a malformed or duplicate state aborts without changing the file.
- **Every write, lease and verdict alike, runs under the store lock**, which this loop shares with the implement loop: take it, assert the branch, re-read the state, write the file, commit exactly that file, release it. Never hold it while reading the diff or running the gate (**Writing a transition** in `implement-issue`'s `trackers/local.md`; the lock's rules: **The single-flight lock** in `REFERENCE.md`).
- **Assert first that the main tree is on `pr.base`, and stop loudly where it is not**: under `work.branch: worktree` with `parallel: false` the implement drain checks issue branches out in place, and a verdict written then lands on someone else's PR branch. Retry once that drain is back on `pr.base`, or run the checkout under `branch:<name>` (**Which tree is the tracker** in `implement-issue`'s `trackers/local.md`).

**Leave `labels.reviewing` off here**: a second clone never sees the lease (**The `reviewing` lease** in `REFERENCE.md`).

**Hint follow-ups** — store writes under the store lock, each one file committed alone, and only for the route the kind's checked value names (**The committed value is the approval** in `REFERENCE.md`):

- **`issue`** — a new issue file without a lifecycle `state:` that a loop selects, deduplicated against the open issue files by the `Hint id: <id>` line.
- **`collect`** — a line appended to the collection's file, which must exist and be open.

The deduplicating read happens **inside** the store lock, right before the write, so that a second review routing the same id finds the first one's entry.
