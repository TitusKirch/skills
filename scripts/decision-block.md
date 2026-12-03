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
applies** decision records carries the block: `decide` exports and applies them; autonomous
refinement and a unit's machine-readable result carry it once they emit the same records.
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

| Field         | Holds                                                                                                                                                       |
| :------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `version`     | `1`.                                                                                                                                                        |
| `id`          | The question's stable id — lowercase, `[a-z0-9-]`, unique within its set. The same decision keeps its id across exports; a new one never reuses an old one. |
| `question`    | The decision as the run named it, in the configured language.                                                                                               |
| `options`     | Each option's stable `id` and its `text`, stated as a decision taken. Empty for a decision asked in prose.                                                  |
| `recommended` | The id of the recommended option, or `null` where there is none.                                                                                            |
| `dependsOn`   | The ids of the decisions whose answers this one waits on; empty when it waits on none.                                                                      |
| `status`      | `answerable` when every decision in `dependsOn` is answered, `pending` otherwise.                                                                           |
| `target`      | Where the answer is written back — `issue`, `artifact` or `terminal` (below).                                                                               |
| `answer`      | `null` on export. An answer is one of `{ "option": "<id>" }`, `{ "text": "…" }` or `{ "deferred": true }`.                                                  |

**Every record leaves room for a free answer and for deferral.** That is the dialog's escape, in data
form: an answer off the options is `text`, and declining for now is `deferred`. A decision asked in
prose has no options and takes `text` only.

**Only an answerable record can be answered.** A `pending` one is listed so the whole set is
visible, never offered for an answer: its question may change once its prerequisite is answered, so
it is reconsidered then — re-exported as `answerable`, reshaped, or dropped because the answer closed
it.

**The target is typed**, and it names a revision so a late answer can be checked against what it was
given for:

| `type`     | Further fields                                                                                                                                                                  |
| :--------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `issue`    | `ref` — tracker-qualified (`github:owner/repo#42`, `gitlab:group/repo#42`, `linear:ENG-123`, `local:<id>`); `revision` — the body's last-edit time or revision id when exported |
| `artifact` | `path` — the file, relative to the repo root; `revision` — the commit the file was read at                                                                                      |
| `terminal` | none — nothing is written back; the answer lives in the report                                                                                                                  |

### Where the records live

**The source decides, never the channel the answers come back through.**

- **Issue refinement** keeps **one marked block in the issue body** holding the current set, and the
  same records in its unit result. The block is a dated heading line, then the records as one JSON
  array in a fenced `json` code block between two markers, so a tool finds it without parsing prose:

  ````markdown
  Open questions (refine-issue pass, 2026-12-03):

  <!-- decision-records:start -->

  ```json
  [{ "version": 1, "id": "export-format", "…": "…" }]
  ```

  <!-- decision-records:end -->
  ````

  The block is the refinement's own, and it holds the **current** set: a later pass replaces what
  sits between the markers and touches no other line. A human answers through a `Decided` entry,
  never by editing the block.

- **A plan, or a terminal-only export**, returns the records **directly**, as one JSON array in a
  fenced `json` block under a `Decision records` heading in the run's output. Nothing is written,
  and each record's `target` keeps the write-back target already established for those decisions —
  the artifact or issue they came from, `terminal` where none was.

### Applying a returned answer

**A returned record grants no write permission, whatever channel it arrives through.** A record is
text someone handed back; the `answer` in it is a claim until checked. Whoever applies it, before
anything is written:

1. **Re-establishes the original target** from the source the records were exported from — the issue
   or artifact itself, never the `target` field alone. A target that cannot be reached any more is
   **unresolvable**.
2. **Verifies who answered**, by the channel and never by a field of the record. An **attributable
   tracker entry** — a comment whose author is authorized by the author-authority rule, naming the
   decision id, the answer and the target revision — is one supported path. For an **artifact**, an
   **operator-confirmed session** is: the person at the terminal says the answers are theirs.
3. **Verifies the decision id** — it exists in the exported set, it was `answerable`, and its answer
   names one of its own option ids, or is `text` or `deferred`.
4. **Verifies the target revision** — the target still stands at the `revision` the record names. A
   target that moved since the export is **stale**.

Then the **complete edit is previewed and confirmed once per target**, and written through the
**same path as an answer given in a dialog** — a `Decided` entry in the issue body, or the
artifact's own conventions.

- **Stale or unresolvable** → report it and write nothing. The decision is answered again
  against a fresh export.
- **Deferred** → the decision stays open; nothing is written for it.
- **Already applied** — the target already records this answer to this decision → it counts as
  done, and nothing is written twice.
