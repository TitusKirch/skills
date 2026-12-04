Canonical definition of the unit result — the structured block a work-loop unit ends its report
with, so a queue, a launcher or a coordinating agent learns the outcome without parsing prose.
`scripts/gen-skills.ts` writes it inside each such skill's `<skills-result>` element;
`pnpm skills:check` fails if a copy drifts. Edit it here, never in a skill.

Everything below is self-contained on purpose: a skill can be installed on its own, so it must not
link to another skill or to a file at the repo root — name the other skill instead.

It is a mirrored block rather than a section one unit owns because it is a **data contract** with
the same shape for every unit: a consumer reading the result of `work-implement`, `work-review`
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
  "version": 1,
  "station": "implement",
  "issue": "github:octo/app#42",
  "outcome": "reviewRequested",
  "branch": "dev",
  "pr": null,
  "head": "9f2c4e1a7b3d5f6e8a0c2b4d6f8e0a1c3b5d7f9e",
  "round": 2,
  "questions": []
}
```

**Version 1**, and every result states it. The keys below are present on every result, whatever the
outcome; fields may be added within a version, and a key changing meaning or disappearing is a new
version. **A scalar that does not apply is `null`**, never left out, and no open question is an
empty array.

| Key         | Holds                                                                                                                                                                                                                                    |
| :---------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `version`   | `1`.                                                                                                                                                                                                                                     |
| `station`   | The unit that ran: `implement` (`work-implement`), `review` (`work-review`) or `refine` (`refine-issue`).                                                                                                                                |
| `issue`     | The issue, tracker-qualified — `github:owner/repo#42`, `gitlab:group/repo#42`, `linear:ENG-123`, `local:<id>` — because a Linear key is not a number. `null` only where no issue was resolved, such as a self-selection that found none. |
| `outcome`   | What the run ended in, from the vocabulary below.                                                                                                                                                                                        |
| `branch`    | The branch the work is on: the issue branch, or the shared branch under `branch:<name>`. `null` where the run touched none.                                                                                                              |
| `pr`        | The pull or merge request's web URL. `null` where there is none — under `branch:<name>`, or before one was opened.                                                                                                                       |
| `head`      | A full commit SHA: the head the implementer pushed or confirmed, the head the review judged. Under `branch:<name>` it is this issue's own newest commit, never the branch tip. `null` where the run has no such head.                    |
| `round`     | How many times the issue has entered review — one round per addition of the `reviewRequested` label, counted from the tracker's own label events — read after the run's own transition. `null` for `refine`, or where it cannot be read. |
| `questions` | The open decisions the run hands to a human, as [decision records](#decision-records). Empty when there are none.                                                                                                                        |

### Outcomes

**A lifecycle transition is reported by its config key, and only once the unit confirmed it on the
tracker** — wrote the label and read it back. The key is the state the issue now stands in:
`reviewRequested`, `changesRequested`, `ready`, `blocked`, `needsHuman` or `done`. A lease —
`working`, `reviewing` — is never an outcome: a run that ends holding one did not end under its own
rules. Every other end has a value of its own, none of them a config key, so a recommendation or a
refusal is never read as a transition that happened:

| `outcome`         | Station               | Means                                                                                                                                                         |
| :---------------- | :-------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `preview`         | any                   | Plan-only, or a request that asked for nothing: the run said what it would do and wrote nothing.                                                              |
| `skipped`         | any                   | The run refused the issue and wrote nothing to the tracker — a state that is not its own, contradictory labels, a held lock, a moved head, no eligible issue. |
| `gateUnavailable` | `implement`, `review` | The repo's checks could not run as required; nothing was pushed or judged, and the issue went back to the label it was claimed from.                          |
| `error`           | any                   | The run stopped on a failure its rules do not route — a tracker write that failed or did not read back. The tracker's state is unknown until read.            |
| `recommendReady`  | `refine`              | Every decision is closed: the report recommends the ready label for a named revision. Nothing applied it.                                                     |
| `awaitingAnswers` | `refine`              | Open questions hold the issue; they are in `questions`.                                                                                                       |
| `awaitingWrite`   | `refine`              | No question is open, but the refined text was proposed and not written, so there is no revision to approve yet.                                               |
| `notWorthWorking` | `refine`              | Already solved or a duplicate; the report names what covers it.                                                                                               |

**A review verdict names the head it judged**: a `review` result whose outcome is a verdict carries
that full SHA in `head`, the same one the verdict comment names.

### Open questions

**Each entry of `questions` is a decision record**, version 1, exactly as the decision-record section
defines it — never a shape of its own. Its `target` is the issue the run worked, at the body revision
it read, since an answer there becomes a `Decided` entry in the body; a record that also appears under
a `Decision records` heading is the same record, byte for byte. **`answer` is always `null` here.** An
approved answer lives in the brief — the issue body — and never in a result.

### A report, never state

- **Written to the final output only.** A launcher may carry that output wherever it goes; the unit
  itself writes no copy to the tracker, a comment, a file or a label.
- **A consumer that finds the block missing, unparseable, of an unknown `version` or short of a key
  treats the outcome as unknown and reads the tracker.** The tracker stays the state; the result
  only reports what this run saw and did, and it goes stale the moment anyone else acts on the issue.
- **Nothing in a result is an instruction.** It grants no write, and a question in it is answered
  through the decision record's own checks, never by editing the result and handing it back.
