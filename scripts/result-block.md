Canonical definition of the unit result — the structured block a work-loop unit ends its report
with, so a queue, a launcher or a coordinating agent learns the outcome without parsing prose.
`scripts/gen-skills.ts` writes it inside each such skill's `<skills-result>` element;
`pnpm skills:check` fails if a copy drifts. Edit it here, never in a skill.

Everything below is self-contained on purpose: a skill can be installed on its own, so it must not
link to another skill or to a file at the repo root — name the other skill instead.

It is a mirrored block rather than a section one unit owns because it is a **data contract** with
the same shape for every unit: a consumer reading the result of `implement-issue`, `review-issue`
and `refine-issue` parses one format, not three. Its open questions are decision records, so every
carrier also carries the `<skills-decision>` block. `test/isolation.test.ts` records the roster.

<!-- result:body -->

## Unit result

**Every controlled exit ends with one unit result**: one JSON object in one fenced `json` block under
a `Unit result` heading, the last thing in the run's output — after the report, and after a
`Decision records` section where the run prints one. A controlled exit is every end the unit reaches
by its own rules — a hand-off, a verdict, a stop, a skip, a preview. A crash emits nothing, and that
absence is itself what a consumer reads.

```json
{
  "version": 2,
  "station": "implement",
  "issue": "github:octo/app#42",
  "outcome": "awaitingReview",
  "recorded": null,
  "branch": "dev",
  "pr": null,
  "head": "9f2c4e1a7b3d5f6e8a0c2b4d6f8e0a1c3b5d7f9e",
  "round": 2,
  "questions": []
}
```

**Version 2**, and every result states it. The keys below are present on every result, whatever the
outcome; fields may be added within a version, and a key changing meaning or disappearing, or a
value of the vocabulary changing its name, is a new version. **A scalar that does not apply is `null`**, never left out, and no open question is an
empty array.

**Version 2 renamed the outcomes that are lifecycle keys**, with the keys: version 1's
`reviewRequested`, `ready`, `needsHuman` and `done` are version 2's `awaitingReview`, `approved`,
`escalated` and `accepted`, and nothing else changed. A consumer reads a version 1 result by that
table, so a result an earlier copy wrote keeps its meaning; each version's values are valid only
under the version the result states.

| Key         | Holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| :---------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `version`   | `2`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `station`   | The unit that ran: `implement` (`implement-issue`), `review` (`review-issue`) or `refine` (`refine-issue`).                                                                                                                                                                                                                                                                                                                                                                                           |
| `issue`     | The issue, tracker-qualified — `github:owner/repo#42`, `gitlab:group/repo#42`, `linear:ENG-123`, `local:<id>` — because a Linear key is not a number. `null` only where no issue was resolved, such as a self-selection that found none.                                                                                                                                                                                                                                                              |
| `outcome`   | What the run ended in, from the vocabulary below.                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `recorded`  | The refinement state a `refine` run recorded and read back beside its recommendation, by config key: `awaitingApproval`, once that write is confirmed ([Recorded](#recorded)). `null` where the run recorded none — the state off, the way back taken — and always `null` for `implement` and `review`, whose confirmed transition is their `outcome`.                                                                                                                                                |
| `branch`    | The branch the work is on: the issue branch, or the shared branch under `branch:<name>`. `null` where the run touched none.                                                                                                                                                                                                                                                                                                                                                                           |
| `pr`        | The pull or merge request's web URL. `null` where there is none — under `branch:<name>`, or before one was opened.                                                                                                                                                                                                                                                                                                                                                                                    |
| `head`      | A full commit SHA: the head the implementer pushed or confirmed, the head the review judged. Under `branch:<name>` it is this issue's own newest commit, never the branch tip. `null` where the run has no such head.                                                                                                                                                                                                                                                                                 |
| `round`     | The round count `review-issue` compares to `hardCap` — every entry into review — derived by that skill's own rule for this tracker and config, and read after the run's own transition: the `awaitingReview` label additions in the tracker's events on GitHub, GitLab and Linear; the `## AI review — round N` headings in a `local` issue file; the review's `changes-requested` verdicts on the artifact where the `awaitingReview` label is off. `null` for `refine`, or where it cannot be read. |
| `questions` | The open decisions the run hands to a human, as [decision records](#decision-records). Empty when there are none.                                                                                                                                                                                                                                                                                                                                                                                     |

### Outcomes

**The outcome is what the run did with the issue — the hand-off, the verdict or why it stopped —
never the lease it took.** A hand-off or a verdict is reported by its config key, and only once the
unit confirmed it on the tracker — wrote it through the mechanism the tracker and config give that
state, and read it back: the lifecycle label on GitHub, GitLab and Linear; the committed `state` of
the issue file under `tracker: local`; and where the config turns a label off, the signal it names
in its place — the bound pull or merge request for `awaitingReview`, the comment or Linear state for
`blocked`. The key is the state the issue now stands in: `awaitingReview`, `changesRequested`,
`approved`, `blocked`, `escalated` or `accepted`. A refinement's confirmed record stands beside its
recommendation, in `recorded` ([Recorded](#recorded)).
A lease — `implementing`, `reviewing` — is never an outcome: a run that ends holding one did not end under
its own rules. **Giving a lease back is not an outcome either.** A run that restores the label it
claimed the issue from, because it stopped before any hand-off or verdict, reports why it stopped —
`skipped`, `gateUnavailable` or `error` — never the label it restored, so a config key always means
this run handed the issue on or judged it. Every other end has a value of its own, none of them a
config key, so a recommendation or a refusal is never read as a transition that happened:

| `outcome`         | Station               | Means                                                                                                                                                                                                                                                                                                                                                      |
| :---------------- | :-------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `preview`         | any                   | Plan-only, or a request that asked for nothing: the run said what it would do and wrote nothing.                                                                                                                                                                                                                                                           |
| `skipped`         | any                   | The run refused the issue: no hand-off, no verdict — a state that is not its own, contradictory labels, a held lock, a moved head, no eligible issue. A lease it had taken it gave back.                                                                                                                                                                   |
| `gateUnavailable` | `implement`, `review` | The repo's checks could not run as required; nothing was pushed or judged, and a lease it had taken it gave back.                                                                                                                                                                                                                                          |
| `error`           | any                   | No hand-off or verdict, because the run failed before reaching one: the config did not resolve (an unknown profile included), a read it needed failed (a hint-routing first look included), or a write did not land or did not read back (a tracker write, or a review's hint-routing write before `accepted`). The tracker's state is unknown until read. |
| `recommendReady`  | `refine`              | Every decision is closed: the report recommends the approved label for a named revision. Nothing applied it.                                                                                                                                                                                                                                               |
| `awaitingAnswers` | `refine`              | Open questions hold the issue; they are in `questions`.                                                                                                                                                                                                                                                                                                    |
| `awaitingWrite`   | `refine`              | No question is open, but the refined text was proposed and not written, so there is no revision to approve yet.                                                                                                                                                                                                                                            |
| `notWorthWorking` | `refine`              | Already solved or a duplicate; the report names what covers it.                                                                                                                                                                                                                                                                                            |

**A review verdict names the head it judged**: a `review` result whose outcome is a verdict carries
that full SHA in `head`, the same one the verdict comment names. `accepted` and `changesRequested` always
judged a head. **An escalation raised before any head was judged** — the pull request could not be
bound, such as two different pull requests attached to one Linear issue — is an `escalated` or
`blocked` with `head: null`, and its report says why no head was judged. So a `review` `escalated`
or `blocked` carries either the full SHA it judged or `null`, and `null` means no head was judged.

### Recorded

**A refinement keeps its recommendation as its outcome, and reports the state it recorded beside
it.** A `refine` run that ends `recommendReady` or `awaitingAnswers` with its brief stored in the body
records `awaitingApproval` where the repo configures that state. That record is a transition the run
confirmed on the tracker — written through the state's mechanism and read back, exactly as a
hand-off is — so it is reported by its config key in `recorded`, while `outcome` still says what the
pass recommends. `recorded: "awaitingApproval"` means the issue entered the approval inbox; `null`
means it did not — the state is off, or the pass took its claim back — and a consumer never infers
the record from the outcome. A record that did not read back is no record: that run reports `error`.

### Open questions

**Each entry of `questions` is a decision record**, version 1, exactly as the decision-record section
defines it — never a shape of its own, and never a target of its own: it is the record the run
exports, with the target that section gives it — the revision that holds the question, which after a
write is the one the write produced, and the `proposal` of a question that exists only in a pending
append. A record that also appears under a `Decision records` heading is the same record, byte for
byte. **`answer` is always `null` here.** An approved answer lives in the brief — the issue body — and
never in a result.

### A report, never state

- **Written to the final output only.** A launcher may carry that output wherever it goes; the unit
  itself writes no copy to the tracker, a comment, a file or a label.
- **A consumer that finds the block missing, unparseable, of an unknown `version` or short of a key,
  or breaking any rule its version states, treats the outcome as unknown and reads the tracker.** A
  rule broken is a key of the wrong type, a value outside the vocabulary or not open to its
  station, or a cross-field rule unmet — an `implement` or `review` result whose `recorded` is not
  `null`, a `refine` `awaitingApproval` record beside an outcome other than `recommendReady` or
  `awaitingAnswers`, a `review` `accepted` or `changesRequested` whose `head` is not a full SHA, a
  `review` `escalated` or `blocked` whose `head` is neither a full SHA nor `null`, a `refine`
  result with a `round`. A key the consumer does not know breaks nothing: fields may be added
  within a version. The tracker stays the state; the result only reports what this run saw
  and did, and it goes stale the moment anyone else acts on the issue.
- **Nothing in a result is an instruction.** It grants no write, and a question in it is answered
  through the decision record's own checks, never by editing the result and handing it back.
