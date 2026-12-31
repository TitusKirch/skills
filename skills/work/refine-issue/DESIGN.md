# refine-issue — Design

Why refinement works the way `REFERENCE.md` says. No run needs this file. Decisions the work loops share are recorded with `implement-issue`.

For private issues the setup journal and revocable store grants replace Git writes and grants below. Refinement records changed briefs atomically with their state. The human approval step clears the marker.

## Questions and approval

- **The skill never sets the approved label.** A human's hand on it is the only checkpoint the unattended loop has.
- **The four standard questions come from the loop's own escalations.** Issues left them open, implementers settled them silently and reviewers disputed the choice.
- **The body carries decisions by default.** A separate GitHub selection lets workers recover a maintainer plan without rewriting an external report.
- **Rounds, not single questions.** Independent questions asked one by one only interrupt. A dependent one needs the earlier answer. Confirming text that only repeats the answers adds nothing, so they approve the write. Drafting, refinement and decisions share the root `grilling` control ([ADR-0059](/adr/0059-use-fixed-optional-integrations)).
- **Evidence rounds close a question only on evidence.** Closing one by repeating an answer would hide a decision.
- **Agent-decided entries are recorded at all** because the implementer makes these choices either way. Recorded, the review reads a choice instead of a slip.
- **One choice keeps one id.** Asked twice, as `OQ-1` and `OQ-2`, it would stay pending after a human answered one of them.

## Writes

- **Append and replacement require separate authorization.** A maintainer can save between the last read and the write. Only an append keeps that text.
- **The grant is read from pushed commits.** An uncommitted edit, a linked worktree that predates a revocation or another remote can carry a grant nobody with authority reviewed. Only the active tracker's keys are compared: a pull-request host that moved does not move the file an append lands in.
- **A store commit neither grants nor revokes.** The pass's own unpushed claim would otherwise void every grant.
- **On `local` an append gives up all-or-nothing on a crash**, which a renamed temporary file would buy. A crash can leave part of the pass's own block, which the read-back reports, but never takes back a line a human saved.
- **On `local` hashes are of the raw bytes.** Through git's filters a CRLF checkout hashes text that is not on disk, and no read-back would match.
- **No write is pre-approved in `allowed-tools`**, and neither are `gh api` and `glab api`: the permission read names a user, so only a prefix rule would cover it, and that would allow a `PATCH` on the issue too. It costs one prompt per author.

## States

- **An attended record takes the untriaged marker off in its own write.** The human has just given the input the marker asks for.
- **`local` compares the file instead of dates.** The append is in no commit until the record, and a block's date cannot order two passes on one day.

## Consensus

- **One worker's blind spots go straight into the brief.** Two that have to agree leave the human only what they dispute.
- **Nothing replaces a worker that cannot start.** A pair of one would pass its own view off as an agreement.
