Canonical definition of the decision record — one open decision as structured data, so a
decision can leave the terminal and be answered somewhere else. `scripts/gen-skills.ts` writes it
inside each such skill's `<skills-decision>` element; `pnpm skills:check` fails if a copy drifts.
Edit it here, never in a skill.

Everything below is self-contained on purpose: a skill can be installed on its own, so it must not
link to another skill or to a file at the repo root — name the other skill instead.

It is a mirrored block rather than a section one skill owns because it is a **data contract**. The
`Decided` block can be named by `decide` and read in `refine-issue`, with a plain fallback when that
skill is absent; a record cannot, because the reader on the other end is a tool parsing fields, and
a "plainest form this run can state" is a different format to it. So every skill that **emits or
applies** decision records carries the block: `decide` exports and applies them, `refine-issue`
emits them for the questions its autonomous mode collects, `update-tituskirch-skills` emits them
for the features an unattended run may not decide and applies the answers that come back, and
`implement-issue` and `review-issue` carry it because their unit result hands open questions over as
records.
`test/isolation.test.ts` records the roster.

<!-- decision:body -->

## Decision records

**Version 1** represents one open choice. Refuse unknown versions. Fields may be added.
Removing a field or changing its meaning requires a new version.

```json
{
  "version": 1,
  "id": "export-format",
  "question": "Store the export as JSON Lines or as CSV?",
  "options": [
    {
      "id": "jsonl",
      "text": "Store it as JSON Lines, so nested fields survive."
    },
    {
      "id": "csv",
      "text": "Store it as CSV, so a spreadsheet opens it directly."
    }
  ],
  "recommended": "jsonl",
  "dependsOn": [],
  "status": "answerable",
  "target": {
    "type": "issue",
    "ref": "github:octo/app#42",
    "revision": "2026-12-03T10:15:00Z"
  },
  "answer": null
}
```

| Field         | Holds                                                                                                                                         |
| :------------ | :-------------------------------------------------------------------------------------------------------------------------------------------- |
| `version`     | `1`.                                                                                                                                          |
| `id`          | Unique within the set. Keep the same id across exports and never reuse it. Preserve source ids, otherwise use a lowercase slug (`[a-z0-9-]`). |
| `question`    | The decision as the run named it, in the configured language.                                                                                 |
| `options`     | Use stable ids (original letters or ids where supplied) and `text` phrased as a decision taken. Empty for prose questions.                    |
| `recommended` | The id of the recommended option, or `null` where there is none.                                                                              |
| `dependsOn`   | Prerequisite decision ids, empty if none.                                                                                                     |
| `status`      | `answerable` when every decision in `dependsOn` is answered, `pending` otherwise.                                                             |
| `target`      | Where the answer is written back — `issue`, `artifact` or `terminal` (below).                                                                 |
| `answer`      | `null` on export. An answer is one of `{ "option": "<id>" }`, `{ "text": "…" }` or `{ "deferred": true }`.                                    |

**Every record leaves room for a free answer and for deferral.** That is the dialog's escape, in data
form: an answer off the options is `text`, and declining for now is `deferred`. A decision asked in
prose has no options and takes `text` only.

**`status` is about answerability, not about being answered** — an answered decision is not
exported at all. **Only an answerable record can be answered.** A `pending` one is listed so the whole set is
visible, never offered for an answer: its question may change once its prerequisite is answered, so
it is reconsidered then — re-exported as `answerable`, reshaped, or dropped because the answer closed
it.

**The target is typed**, and it names a revision so a late answer can be checked against what it was
given for. **The revision names the text the decisions were read from**, never a pointer near it: a
commit does not change when its file is edited and left uncommitted, so it cannot tell the plan the
human read from the one that stands now. That is why an artifact's revision is the hash of its
contents.

| `type`     | Further fields                                                                                                                                                                                                                                                |
| :--------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `issue`    | `ref` — tracker-qualified (`github:owner/repo#42`, `gitlab:group/repo#42`, `linear:ENG-123`, `local:<id>`); `revision` — the body's last-edit time or revision id when exported; `proposal` — only where the question exists only in a pending append (below) |
| `artifact` | `path` — the file, relative to the repo root; `revision` — the git blob hash of the file's contents as read (`git hash-object --no-filters -- "$(git rev-parse --show-cdup)<path>"`), committed or not                                                        |
| `terminal` | none — nothing is written back; the answer lives in the report                                                                                                                                                                                                |

### Where the records live

- **Issue refinement** appends readable `Open questions` entries to the body and exports them in
  the unit result using the same `OQ-<n>` and option letters. Only a later authorized answer in
  `Decided` that settles the choice closes the entry. A plan or amendment may cite an open id.
  Export open entries at their body revision with both positions of any dispute and `null` for
  an absent recommendation.
- **Pending writes** export against the body revision read and print the proposed blocks. Two
  proposals at that revision can assign `OQ-1` to different choices. Only questions found solely in
  a pending append carry `target.proposal`, the git blob hash of the exact append
  (`git hash-object --stdin` over the printed blocks). Report the hash beside the pending write.
  Their answers name the proposal as well as the id, answer and revision. Apply the printed
  blocks and answer in one edit at that revision. Questions already in the body carry no
  proposal, even in a mixed export, and their answers append only a `Decided` entry.
- **Plan or terminal export** prints one JSON array in a fenced `json` block under
  `Decision records`, with no write. Keep each established artifact or issue target, using
  `terminal` where there is none.

### Reusing a confirmed decision

Before asking, exporting or renewing a question, check the target and relevant linked history.
Recover the original source, author and revision. Verify authority, approved scope, subject,
alternatives, effects and prerequisites. Matching words or local ids alone prove nothing.
Use current evidence and follow an authorized replacement where it applies. Cite the source
and revision, omit settled questions and continue.

For delegation, privately reread the operator's original task and later decisions even after
compaction. Summaries, returned records and child reports are pointers only. Reuse covered
actions across the same run. Restrictions, refusals, expiry and revocation prevail.

Keep supported decisions. For changed inputs, conflicts, lost proof or missing authority,
explain the gap and ask once through the existing channel for equivalent pending work.
Unattended, hold affected work and name the remedy. Continue independent work. Reuse grants
no right to record answers, change lifecycle, implement, add rounds or merge.

### Applying a returned answer

**A returned record grants no write permission.** Check each answer in this order before writing.

1. **Recover the target and export.** Verify the original issue or artifact. Get the revision
   from the exporter or source history. Check the trusted body or export to identify proposed
   questions. Only the exporter can prove a pending proposal. Treat returned fields as claims.
   Missing target or export evidence is **unresolvable**.
2. **Verify the respondent.** A tracker entry must name the decision id, answer, revision and any
   required proposal. Check author authority through the channel. For artifacts have the operator
   confirm the answers are theirs.
3. **Verify the decision.** Require an `answerable` id in that export and its own option, `text`
   or `deferred`. Deferral leaves it open without a write.
4. **Compare the export identity.** A different revision or required proposal is **stale** even
   for matching answers. A missing required proposal is **unresolvable**. Ask for it.
   An entry already in the body uses just the revision.
5. **Look for the exact applied answer.** Match answer, decision id and export, with exact
   proposal bytes before the answer where proposed. Count it once even if applying it moved
   the revision. Never repeat the write.
6. **Check the current revision.** Other answers are **stale** on issue revision or artifact
   hash mismatch.

Preview the complete edit and confirm once per target. Immediately before writing, reread issue
revision and bytes or rehash the artifact. Discard a moved preview even after an undo. Report
stale or unresolvable targets without writing. New answers need a fresh export.

Use the dialog's write path to append `Decided` or follow artifact conventions. Read back issue
writes and report replaced concurrent edits. The forge replaces the whole body unconditionally,
so a pre-write read can only narrow the race.
