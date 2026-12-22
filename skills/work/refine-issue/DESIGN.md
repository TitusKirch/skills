# refine-issue — Design

Why refinement works the way `REFERENCE.md` says. No run needs this file. Decisions the work loops share are recorded with `implement-issue`.

For private issues the setup journal and revocable store grants replace Git writes and grants below. Refinement records changed briefs atomically with their state. The human approval step clears the marker.

## Questions and approval

- **The skill never sets the approved label.** A human's hand on it is the only checkpoint the unattended loop has. A command printed for a label the issue has not earned would invite the very approval the run refuses to give.
- **The four standard questions come from the loop's own escalations.** Issues left these four open without noticing, the implementer settled them silently, and the reviewer disputed the choice.
- **The answers go into the body.** The loop reads it as its brief, and a worker never sees an answer in a comment.
- **An interview, not a batch of judgements to approve.** The second question usually depends on the answer to the first. The root `grilling` control is shared by drafting, refinement and decision sessions. [ADR-0059](/adr/0059-use-fixed-optional-integrations).
- **Agent-decided entries are recorded at all** because the implementer makes these choices either way. Recorded, the review reads a choice instead of a slip.
- **One choice keeps one id.** Asked twice, as `OQ-1` and `OQ-2`, it would stay pending after a human answered one of them.

## Writes

- **Append and replacement require separate authorization.** Nothing stops a maintainer from saving between the run's last read and its write, so a replacement can drop their text whatever was compared before, and the read-back can only report the loss. An append grant covers only the operation that keeps concurrent text.
- **The grant is read from pushed commits.** An uncommitted edit of the key resolves exactly like a grant somebody reviewed. A linked worktree can predate a revocation, and another remote can carry a commit nobody with authority here saw. Only the active tracker's keys are compared: a pull-request host that moved does not move the file an append lands in.
- **A store commit neither grants nor revokes.** The pass's own claim is an unpushed commit on the governing tree. Read there, it would void every grant.
- **On `local` an append gives up all-or-nothing on a crash**, which a renamed temporary file would buy. A crash can leave part of the pass's own block, which the read-back reports, but never takes back a line a human saved.
- **On `local` hashes are of the raw bytes.** Through git's filters a CRLF checkout hashes text that is not on disk, and no read-back would match.
- **No write is pre-approved in `allowed-tools`**, and neither are `gh api` and `glab api`: the permission read names a user, so only a prefix rule would cover it, and that would allow a `PATCH` on the issue too. It costs one prompt per author. The autonomous mode changes who confirms, not what the client permits.

## States

- **An attended record takes the untriaged marker off in its own write.** The human has just given the input the marker asks for. A second command, or a label cleared while nobody watched, both cost more.
- **A stale claim is judged by its age, not by a missing lock.** A pass in another clone holds a lock nobody here can see.
- **`local` compares the file instead of dates.** The append is in no commit until the record, and a block's date cannot order two passes on one day.

## Consensus

- **One worker's blind spots go straight into the brief**: a question it does not see is never asked, and an answer it overreaches on is written as settled. Two that have to agree leave the human only what they dispute.
- **Nothing replaces a worker that cannot start.** A pair of one would pass its own view off as an agreement.
- **Consensus settles content.** The operator controls publication separately. An explicit attended authorization can cover the agreed block on the verified revision.
