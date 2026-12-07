# review-issue — Design

Why the review works the way `REFERENCE.md` says. No run needs this file. Decisions both loops share are recorded with `implement-issue`.

## Verdicts and rounds

- **Only a blocking finding opens a round.** Otherwise each imagined fault gets a broad fix, and the fix the next, narrower edge case, round after round.
- **An unreadable value is never the permissive reading.** A missing round count read as zero never trips `hardCap`, an empty draft state read as "already ready" skips the flip, and an unreadable timeline read as "never a draft" lets stale rows through. Each fails in the direction the check exists to guard.
- **The schema cannot reject a `hardCap` below `maxRounds`**, since a profile overlay can set either key alone. So the review checks the pair.
- **The round count is left one too high after a reclaim.** That only escalates earlier.
- **A `Decided` block after the push goes back even where the head meets it.** The implementer has not worked against it. Neither the push nor the label event can be the cutoff: a human can write between the two, and a reclaim re-adds the label without a push.
- **The findings record exists because no reading of Markdown tells a finding from a quoted example every time.** Its place directly under the opening line identifies it: nothing above it can open a fence.
- **Under `local` the verdict is part of the issue file.** A second file would split one document, and the next implement round would have to know about it.

## The gate

- **A tier never accepts.** CI can be path-filtered, so its green may rest on one docs job, and nothing the review can read says which jobs make up the full gate. What a tier saves is the full run on the rounds that go back.
- **Tiers match paths only.** The repo knows what its files feed; the review does not.
- **A head that changes the config runs the full gate**, or a change could declare the tier it is checked by.
- **A tip moved by disjoint files still makes the gate stale.** Disjoint files do not make two changes independent.

## Waiting for CI

- **The un-draft comes after the verdict.** Doing it first, to give CI a head start, spends the runs the draft exists to save.
- **The deadline is derived on every poll.** A wait outlasts one tool call, and a shell variable does not survive it. The un-draft alone is no base: a re-work round on a ready pull request writes no new event, so its deadline would have passed before the first poll.
- **The un-draft, never the deadline's base, decides which rows count.** The base can be the head's commit, which is older than the draft's own rows.
- **A draft's summary job can be green over skipped work**, and the run after the un-draft takes seconds to register. Dropping `skipping` rows alone would accept a head CI never analysed.
- **Failed jobs are never re-run.** A run repeated until it is green hides a flake behind an accept.
- **A round spent on an outage changes code that was never wrong.** So a red needs evidence against the change before it goes back.
- **A late result is picked up narrowly.** The window opens at the comment, since a person can answer between it and the label move. A missed pickup costs a person one look; a wrong one overwrites their decision.

## Hints

- **The `accepted` label comes last** because selection skips an accepted issue, so a routing write after it would be lost when it failed.
- **A collection entry is its own comment.** Rewriting the description loses whatever another review or a human wrote between the read and the write, and no tracker here offers a conditional update.
- **A duplicate is reported, never settled.** No tracker makes a close or a delete conditional on the revision a look saw, and a review may run as a maintainer's own account, so nothing proves whose a match is. Holding back the verdict would not help either: every retry meets the same matches.
- **The route has to be committed.** The resolver reads the file on disk, so a local edit would otherwise authorize a write the repo never approved.
