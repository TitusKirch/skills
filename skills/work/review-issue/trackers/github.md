# Tracker — GitHub (`gh`)

The **GitHub** branch of `review-issue` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `github`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

**Label moves** use one `gh api -X PATCH repos/<owner>/<repo>/issues/<n> --input <json-file>`. Preserve unrelated labels and other assignees. Include `assignees` only for a [lease assignment change](../REFERENCE.md#lease-assignee). Read both fields back and check paginated history. Separate events alone cannot prove a common write on resume or reconcile.

**Approved revision** — what the requirements are when the body was edited after the label (**Author authority** in `REFERENCE.md`), on a first review and a re-review alike:

```sh
sh "$skill/templates/work-loop.sh" approved github <n> review
```

The claim took the label off, so this reads the last time `approved` was added, whether or not it was removed since; never added, the first changes-requested label. An approval withdrawn before the claim is not looked for: `implement-issue` claims only under a standing label.

| `approved`   | The review                                                                                                                                 |
| :----------- | :----------------------------------------------------------------------------------------------------------------------------------------- |
| `current`    | the body is the requirement, once `approval.login` has authority                                                                           |
| `revision`   | `text` is the requirement, plus what authorized editors changed in `later`, each revision judged by its own editor                         |
| `unreadable` | `escalated`, never a review against the newer text                                                                                         |
| `none`       | neither opening label was ever set: `escalated`, its comment saying that. With `labels.approved: false` it is normal and escalates nothing |

A non-zero exit is a failed read, not a verdict: nothing is escalated as `none`.

**Hint follow-ups** — only on a verdict settled as `accepted`, before its label, and **only the one command the kind's checked route names** (**The committed value is the approval** in `REFERENCE.md`), never both. The text comes from a file, so that the shell runs none of its backticks; `<sha>` is the full reviewed SHA:

```sh
# issue: the file holds the hint's own verdict line, <title> is the hint in a few words.
sh "$skill/templates/work-loop.sh" hint-issue <hint id> <n> <sha> "<title>" < <file>
# collect: the file holds one line, `<kind> · <severity> — <what and where>`.
sh "$skill/templates/work-loop.sh" hint-collect <collection> <hint id> <n> <sha> < <file>
```

Both follow [Concurrent reviews](../REFERENCE.md#concurrent-reviews) and print one line:

- **Exit 0 — the hint is at its destination**: `created`, `added`, `linked` or `duplicate`, with the issue or entry. A collection's line says `checked` or `unchecked`; a `checked` one is a ticked hint that came back, and the verdict says so. `duplicate` names every match to report.
- **Exit 3, `hint-collect` only** — the collection is no open issue: **The missing collection** in `REFERENCE.md`.
- **Any other exit — routing is not settled**: no `accepted`, and the next review runs the same command under the same id.

**The pull request's hint list** (`onDone: list`) is a `## Review hints` section of the bound PR's body, written with `gh pr edit "$pr" --repo "$pr_repo" --body-file <file>`: re-read the body first, replace the section where it exists and append it where not, and keep everything outside it byte for byte.

## Late CI assignee removal

For CI-timeout escalation only, verify the recorded claim and continuous ownership up to the marker. In the paginated timeline after the marker, match one `unassigned` for that assignee in a contiguous group with the escalation's label events, in any order. All must share the marker author's actor ID and the same `created_at`. A different actor or time, an intervening event or a later assignee change stops late CI.
