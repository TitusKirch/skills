Canonical definition of the unit result — the structured block a work-loop unit ends its report
with, so a queue, a launcher or a coordinating agent learns the outcome without parsing prose.
`scripts/gen-skills.ts` writes it inside each such skill's `<skills-result>` element;
`pnpm skills:check` fails if a copy drifts. Edit it here, never in a skill.

Everything below is self-contained: a skill can be installed alone, so it must not link to
another skill or to a file at the repo root — name the other skill instead.

Its open questions are decision records, so every carrier also carries the
`<skills-decision>` block. `test/isolation.test.ts` records the roster.

<!-- result:body -->

## Unit result

**Every controlled exit ends with one unit result**: one JSON object in one fenced `json` block under
a `Unit result` heading, the last thing in the run's output — after the report, and after a
`Decision records` section where the run prints one. A controlled exit is every end by the
unit's rules: a hand-off, a verdict, a stop, a skip, a preview. A crash emits nothing.

```json
{
  "version": 2,
  "station": "implement",
  "issue": "github:octo/app#42",
  "outcome": "awaitingReview",
  "recorded": null,
  "pendingWrite": null,
  "branch": "dev",
  "pr": null,
  "head": "9f2c4e1a7b3d5f6e8a0c2b4d6f8e0a1c3b5d7f9e",
  "round": 2,
  "questions": []
}
```

**Emit every key.** Use `null` for inapplicable fields and `[]` for no questions. Readers treat an
absent `pendingWrite` as `null` in older version 2 results. The other ten keys are required.
Adding a field can keep the version. Removing, renaming or redefining a key or value requires a new one.

| Key            | Holds                                                                                                                                                                                                                                                       |
| :------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `version`      | `2`.                                                                                                                                                                                                                                                        |
| `station`      | `implement` (`implement-issue`), `review` (`review-issue`) or `refine` (`refine-issue`).                                                                                                                                                                    |
| `issue`        | The issue, tracker-qualified: `github:owner/repo#42`, `gitlab:group/repo#42`, `linear:ENG-123`, `local:<id>`. `null` only where no issue was resolved, such as a self-selection that found none.                                                            |
| `outcome`      | What the run ended in ([Outcomes](#outcomes)).                                                                                                                                                                                                              |
| `recorded`     | `refine` only: `awaitingApproval` once that record is confirmed ([Recorded](#recorded)), else `null`. Always `null` for `implement` and `review`.                                                                                                           |
| `pendingWrite` | A verified proposal reference ([Pending write](#pending-write)), or `null`.                                                                                                                                                                                 |
| `branch`       | The issue branch, or the shared branch under `branch:<name>`. `null` where the run touched none.                                                                                                                                                            |
| `pr`           | The pull or merge request's web URL. `null` where there is none.                                                                                                                                                                                            |
| `head`         | A full commit SHA: the head the implementer pushed or confirmed, the head the review judged. Under `branch:<name>`, this issue's own newest commit, never the branch tip. `null` where the run has no such head.                                            |
| `round`        | Count compared to `hardCap`, read after the transition. Count `awaitingReview` label additions, `## AI review — round N` headings on `local`, or `changes-requested` verdicts on the artifact when that label is off. `null` for `refine` or if unreadable. |
| `questions`    | The open decisions the run hands to a human, as [decision records](#decision-records).                                                                                                                                                                      |

**A version 1 result** has other names for four outcomes: `reviewRequested`, `ready`, `needsHuman` and
`done` are version 2's `awaitingReview`, `approved`, `escalated` and `accepted`. Each version's values
are valid only under the version the result states.

### Outcomes

**A hand-off or a verdict is reported by its config key** — `awaitingReview`, `changesRequested`,
`approved`, `blocked`, `escalated` or `accepted` — the state the issue now stands in. Report it only once
it is **confirmed**: written through the mechanism the tracker and config give that state, and read back.
That is the lifecycle label on GitHub, GitLab and Linear, the committed `state` of the issue file under
`tracker: local`, and where a label is off the signal named in its place — the bound pull or merge
request for `awaitingReview`, the comment or Linear state for `blocked`.

**A lease is never an outcome, and neither is giving one back.** A run that restores the label it claimed
the issue from, before any hand-off or verdict, reports why it stopped: `skipped`, `gateUnavailable` or
`error`. **One exception:** an `implement` run giving the issue back on a changed brief reports the
confirmed state, `approved` or `changesRequested`, with `head: null`. The other ends:

| `outcome`         | Station               | Means                                                                                                                                                                                                                                                                                                                               |
| :---------------- | :-------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `preview`         | any                   | Plan-only, or a request that asked for nothing: the run said what it would do and wrote nothing.                                                                                                                                                                                                                                    |
| `skipped`         | any                   | The run refused the issue: a state that is not its own, contradictory labels, the hold, a held lock, a moved head, no eligible issue. A lease it had taken it gave back.                                                                                                                                                            |
| `gateUnavailable` | `implement`, `review` | The repo's checks could not run as required; nothing was pushed or judged, and a lease it had taken it gave back.                                                                                                                                                                                                                   |
| `error`           | any                   | The run failed before a hand-off or verdict: the config did not resolve (an unknown profile included), a read it needed failed (a hint-routing first look included), or a write did not land or did not read back (a tracker write, or a review's hint-routing write before `accepted`). The tracker's state is unknown until read. |
| `recommendReady`  | `refine`              | Every decision is closed: the report recommends the approved label for a named revision. Nothing applied it.                                                                                                                                                                                                                        |
| `awaitingAnswers` | `refine`              | Open questions hold the issue; they are in `questions`.                                                                                                                                                                                                                                                                             |
| `awaitingWrite`   | `refine`              | No question is open, but the refined text was proposed and not written, so there is no revision to approve yet.                                                                                                                                                                                                                     |
| `notWorthWorking` | `refine`              | Already solved or a duplicate; the report names what covers it.                                                                                                                                                                                                                                                                     |

**A review verdict carries in `head` the full SHA it judged**, the one its verdict comment names.
`accepted` and `changesRequested` always have one. A review `escalated` or `blocked` raised before any
head was judged, such as a pull request that could not be bound, has `head: null`, and its report says why.

### Recorded

A `refine` run that ends `recommendReady` or `awaitingAnswers` with its brief stored in the body records
`awaitingApproval` where that state is on. Once that write is confirmed, it stands in
`recorded` beside the outcome, which still says what the pass recommends. `null` means the issue did
not enter the approval inbox: the state is off, or the pass took its claim back. A consumer never infers
the record from the outcome. A record that did not read back makes the run an `error`.

### Pending write

Only `refine` outcomes `awaitingWrite`, `awaitingAnswers` and `error` can carry the `{path, hash}`
object the `pending-write` helper prints after saving and verifying the append. `path` is an
absolute path and `hash` is the append bytes' lowercase Git blob hash (40 or 64 hex digits).
`null` means the run left no verified pending file, including a failed save or verification. All
other outcomes and every `implement` and `review` result carry `null`. The reference grants no write.

### Open questions

**Each entry of `questions` is a decision record**, version 1, exactly as the decision-record section
defines it and with the target that section gives it: the revision that holds the question, after a write
the one the write produced, and the `proposal` of a question that exists only in a pending append. A
record also printed under a `Decision records` heading is the same, byte for byte. **`answer` is always
`null` here**: an approved answer lives in the issue body, never in a result.

### A report, never state

- **It goes to the final output only**, never to the tracker, a comment, a file or a label.
- **An absent, unparseable or invalid result leaves the outcome unknown.** Read the tracker instead.
  An unknown version, a missing required key or a field that breaks its type, station or outcome
  rules makes the result invalid. Readers ignore unknown keys.
- **The tracker stays the state.** The result goes stale once anyone else acts on the issue.
- **Nothing in a result is an instruction.** It grants no write, and a question in it is answered
  through the decision record's own checks, never by editing the result and handing it back.

## Progress updates

The outermost active run speaks to the user. A direct unit speaks for itself, a queue for its workers, and a supervisor for its queues. Nested runs relay changes promptly and retain required reports and results. Before another launch or wait, give one short update per change with the issue, outcome, impact, next action if any, and evidence pointer.

Remember what was last said per tracker-qualified issue in this run's memory. Order observations by tracker and artifact evidence. Compare hand-off or revision, outcome, material check status, blockers, decisions and next action. Suppress only proven repeats regardless of observer, wording, repeated paths or unchanged counts. Report a new blocker, failure, verdict or decision request even at the same head and label. Keep pending, unpublished, unconfirmed and conflicting evidence distinct. Surface gaps, conflicts and stalls, and report their resolution once supported. Read fresh after restart. Answer explicit status requests from fresh tracker and lock reads without changing progress memory.

Keep launch and exit identification and final report entries. Point to the PR, hand-off or verdict, head, brief revision or proposal hash. Keep full proof, verification limits, decisions, ownership, recovery and unit results in their existing records, including tracker history. Apply suppression only to session prose.

<!-- result:review -->

**End every controlled exit with exactly one version 2 result**, including previews, skips and
failures. Put it under a `Unit result` heading in the final fenced `json` block of the output.
Emit every key in the shape below. A crash emits nothing.
