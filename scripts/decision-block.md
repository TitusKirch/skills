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
emits them for the questions its autonomous mode collects, `tituskirch-skills-config` emits them
for the features an unattended run may not decide and applies the answers that come back, and a
unit's machine-readable result carries it once it emits the same records.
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

| `type`     | Further fields                                                                                                                                                                  |
| :--------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `issue`    | `ref` — tracker-qualified (`github:owner/repo#42`, `gitlab:group/repo#42`, `linear:ENG-123`, `local:<id>`); `revision` — the body's last-edit time or revision id when exported |
| `artifact` | `path` — the file, relative to the repo root; `revision` — the git blob hash of the file's contents as read (`git hash-object <path>`), committed or not                        |
| `terminal` | none — nothing is written back; the answer lives in the report                                                                                                                  |

### Where the records live

**The source decides, never the channel the answers come back through.**

- **Issue refinement** keeps the current set in the issue body as the `Open questions` block that
  `refine-issue` defines — readable entries, appended and never edited — and carries the same
  decisions as records in its unit result. A record for such an entry takes the entry's ids: the
  question's `OQ-<n>` and each option's letter, so the entry in the body and the record outside it
  name one decision the same way. Which entries are still open — none named by a later `Decided`
  entry — is `refine-issue`'s rule, and an answered entry is not exported again. A pass that wrote
  nothing, for want of a standing approval, exports against the revision it read and prints its
  blocks as a pending write; that pending write is part of the export, so an answer to it is
  applied as **one edit** that appends the printed blocks and then the answer, and only while the
  body still stands at that revision.

- **A plan, or a terminal-only export**, returns the records **directly**, as one JSON array in a
  fenced `json` block under a `Decision records` heading in the run's output. Nothing is written,
  and each record's `target` keeps the write-back target already established for those decisions —
  the artifact or issue they came from, `terminal` where none was.

### Applying a returned answer

**A returned record grants no write permission, whatever channel it arrives through.** A record is
text someone handed back; the `answer` in it is a claim until checked. Whoever applies it, before
anything is written:

1. **Re-establishes the original target and the export** from the source the records were exported
   from — the issue or artifact itself, never the `target` field alone. The **trusted revision** is
   the one the export recorded: the records the exporting run produced where this session holds
   them, otherwise the source's own history (the issue's edit history, the file's git history). A
   returned record's own `revision` is a claim to compare against it, never a substitute for it. A
   target that cannot be reached any more, or an export whose revision neither shows, is
   **unresolvable**.
2. **Verifies who answered**, by the channel and never by a field of the record. An **attributable
   tracker entry** — a comment whose author is authorized by the author-authority rule, naming the
   decision id, the answer and the target revision — is one supported path. For an **artifact**, an
   **operator-confirmed session** is: the person at the terminal says the answers are theirs.
3. **Verifies the decision id** — it exists in the exported set, it was `answerable`, and its answer
   names one of its own option ids, or is `text` or `deferred`.
4. **Checks whether the answer is already applied** — the target records **this** answer to **this**
   decision id, from an earlier apply or a dialog. Then it counts as done and nothing is written
   again, even though that very write moved the target's revision. This check comes **before** the
   revision check: otherwise a retry of an answer that already landed reads as stale.
5. **Verifies the target revision** — the returned record names the trusted revision, and the target
   still stands at it: an issue's current body revision, an artifact's current contents hashed the
   same way. A returned revision that differs from the trusted one, or a target that moved since the
   export — while not already recording this answer — is **stale**. A **different** answer at a
   moved revision is held as stale too, never written over the one that moved it.

Then the **complete edit is previewed and confirmed once per target**, and written through the
**same path as an answer given in a dialog** — a `Decided` entry in the issue body, or the
artifact's own conventions.

- **Already applied** — the target already records this answer to this decision → it counts as
  done, and nothing is written twice.
- **Stale or unresolvable** → report it and write nothing. The decision is answered again
  against a fresh export.
- **Deferred** → the decision stays open; nothing is written for it.
