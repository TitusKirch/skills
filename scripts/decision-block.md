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
emits them for the questions its autonomous mode collects, `tituskirch-skills-setup` emits them
for the features an unattended run may not decide and applies the answers that come back, and
`implement-issue` and `review-issue` carry it because their unit result hands open questions over as
records.
`test/isolation.test.ts` records the roster.

<!-- decision:body -->

## Decision records

One open decision as data: what is asked, what can be answered, and where the answer has to go.
**Version 1**, and every record states it, so a consumer can refuse a shape it does not know rather
than misread it. Fields may be added within a version; a field changing meaning or disappearing is a
new version.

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

| Field         | Holds                                                                                                                                                                                                                                       |
| :------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `version`     | `1`.                                                                                                                                                                                                                                        |
| `id`          | The question's stable id, unique within its set. The same decision keeps its id across exports; a new one never reuses an old one. Ids a source already gives its decisions are taken as they are; otherwise a lowercase slug, `[a-z0-9-]`. |
| `question`    | The decision as the run named it, in the configured language.                                                                                                                                                                               |
| `options`     | Each option's stable `id` — the source's own, such as an option letter, where it has one — and its `text`, stated as a decision taken. Empty for a decision asked in prose.                                                                 |
| `recommended` | The id of the recommended option, or `null` where there is none.                                                                                                                                                                            |
| `dependsOn`   | The ids of the decisions whose answers this one waits on; empty when it waits on none.                                                                                                                                                      |
| `status`      | `answerable` when every decision in `dependsOn` is answered, `pending` otherwise.                                                                                                                                                           |
| `target`      | Where the answer is written back — `issue`, `artifact` or `terminal` (below).                                                                                                                                                               |
| `answer`      | `null` on export. An answer is one of `{ "option": "<id>" }`, `{ "text": "…" }` or `{ "deferred": true }`.                                                                                                                                  |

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

Before asking, exporting or renewing a question, read the current decision history of the
established target and relevant linked sources. Recover the answer's source, author and
revision from the original evidence. Apply author authority and the workflow's approved scope.
Prior prompts, summaries and returned records are pointers to verify.

Match the subject, affected scope, alternatives, consequences and prerequisites. Wording and
local ids can coincide across different choices. Check that the supporting evidence still holds
and that no authorized entry supersedes the answer. Follow a verified replacement where it
covers the choice. Cite the applicable source and revision, omit the settled question and
proceed within its scope.

When evidence is missing, sources conflict without a clear authorized replacement, a relevant
revision or prerequisite changed, or permission is needed, preserve the part still supported.
Report the gap and ask only for the missing evidence, decision or grant through the station's
existing path. Continue independent work within its own scope. Reuse grants no permission to
record an answer, change lifecycle, implement, add rounds or merge.

### Applying a returned answer

**A returned record grants no write permission.** Check each answer in this order before writing.

1. **Recover the target and export.** Consult the original issue or artifact. Take the trusted
   revision from the exporting run or source history. Only the exporting run can prove a pending
   proposal. Use its export or the trusted revision's body to tell whether a question is proposed.
   The returned target, revision and proposal are claims. An unreachable target or unrecoverable
   export is **unresolvable**.
2. **Verify the respondent.** A tracker entry names the decision id, answer, revision and any
   required proposal. Check its author through author authority. For an artifact the operator
   confirms that the answers are theirs. Identity comes from the channel.
3. **Verify the decision.** The id belongs to the export, was `answerable`, and names one of its own
   options or uses `text` or `deferred`. Deferral leaves the choice open and writes nothing.
4. **Compare the export identity.** A different revision or required proposal is **stale**, even
   if the id and option agree. A missing required proposal is **unresolvable**. Ask the respondent
   to name it. An entry already in the body uses the revision alone.
5. **Look for the exact applied answer.** Match this answer, decision id and export. For a proposed
   question, the exact proposal bytes must precede the answer. Count that as done without writing
   again even when its application moved the revision.
6. **Check the current revision.** Any remaining answer is **stale** if the issue body revision or
   artifact content hash differs from the trusted revision.

Preview the complete edit and confirm once per target. Immediately before writing, re-read both
the issue's revision and body bytes, or hash the artifact again. Discard a moved preview even if
an issue edit was undone and the bytes match. Report a stale or unresolvable target and write
nothing there. Use a fresh export for a new answer.

Write through the dialog's path, appending a `Decided` entry or using the artifact's conventions.
Read back each issue write and report concurrent edits it replaced. The pre-write re-read narrows
the race because the forge replaces the whole body without a conditional write.
